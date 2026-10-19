-- Mantapa: storage buckets and policies (PRD §10.8). 2 MB cap per object (client compresses first).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('hall-photos', 'hall-photos', true,  2097152, array['image/webp','image/jpeg','image/png']),
  ('avatars',     'avatars',     true,  2097152, array['image/webp','image/jpeg','image/png']),
  ('private',     'private',     false, 2097152, null),
  -- Direct UPI (PRD §6): manager QR codes and customer payment screenshots. Private: signed URLs
  -- only (the app asks for 5-minute links), images only.
  ('payment-qr',     'payment-qr',     false, 2097152, array['image/webp','image/jpeg','image/png']),
  ('payment-proofs', 'payment-proofs', false, 2097152, array['image/webp','image/jpeg','image/png'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 'halls/{hall_id}/...' -> true only for that hall's manager (or an aal2 admin).
-- Parses defensively so a malformed path is a plain "no", never a cast error.
create function public.can_write_hall_photo(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_parts text[] := string_to_array(p_name, '/');
begin
  if coalesce(array_length(v_parts, 1), 0) < 3 or v_parts[1] <> 'halls'
     or v_parts[2] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.manages_hall(v_parts[2]::uuid) or public.is_admin();
end $$;
revoke all on function public.can_write_hall_photo(text) from public, anon;
grant execute on function public.can_write_hall_photo(text) to authenticated, service_role;

-- hall-photos: public read via public URL; list/write only by the hall's manager.
create policy hall_photos_manage_select on storage.objects for select to authenticated
  using (bucket_id = 'hall-photos' and public.can_write_hall_photo(name));
create policy hall_photos_manage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'hall-photos' and public.can_write_hall_photo(name));
create policy hall_photos_manage_update on storage.objects for update to authenticated
  using (bucket_id = 'hall-photos' and public.can_write_hall_photo(name))
  with check (bucket_id = 'hall-photos' and public.can_write_hall_photo(name));
create policy hall_photos_manage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'hall-photos' and public.can_write_hall_photo(name));

-- avatars: '{user_id}/...' public read via public URL, owner-only writes.
create policy avatars_owner_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- private: '{user_id}/...' receipts/exports written by the service role; the owner may read
-- (i.e. create signed URLs). No public URL exists for this bucket.
create policy private_owner_select on storage.objects for select to authenticated
  using (bucket_id = 'private' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------- payment-qr
-- 'halls/{hall_id}/...'. Written by the hall's manager (can_write_hall_photo: same path rule).
-- Readable (= signed URL) by the manager, aal2 admins, and the customer of a booking at that hall
-- whose advance is due right now, for the hall's current QR only.
create function public.can_read_payment_qr(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_parts text[] := string_to_array(p_name, '/');
  v_hall uuid;
begin
  if coalesce(array_length(v_parts, 1), 0) < 3 or v_parts[1] <> 'halls'
     or v_parts[2] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  v_hall := v_parts[2]::uuid;
  return public.manages_hall(v_hall) or public.is_admin()
      or exists (select 1 from public.bookings b join public.halls h on h.id = b.hall_id
                  where b.hall_id = v_hall and h.upi_qr_path = p_name
                    and b.customer_id = auth.uid() and not b.walk_in
                    and b.status in ('held','awaiting_payment') and b.expires_at > now());
end $$;

create policy payment_qr_select on storage.objects for select to authenticated
  using (bucket_id = 'payment-qr' and public.can_read_payment_qr(name));
create policy payment_qr_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-qr' and public.can_write_hall_photo(name));
create policy payment_qr_update on storage.objects for update to authenticated
  using (bucket_id = 'payment-qr' and public.can_write_hall_photo(name))
  with check (bucket_id = 'payment-qr' and public.can_write_hall_photo(name));
create policy payment_qr_delete on storage.objects for delete to authenticated
  using (bucket_id = 'payment-qr' and public.can_write_hall_photo(name));

-- ---------------------------------------------------------------- payment-proofs
-- 'bookings/{booking_id}/...'. Uploaded by the booking's customer only while the advance is due;
-- never updated or deleted by clients (the proof must stay as submitted). Readable by the
-- customer, the hall's manager and aal2 admins (bookings RLS decides).
create function public.payment_proof_booking(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when p_name ~ '^bookings/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
              then split_part(p_name, '/', 2)::uuid end
$$;

create function public.can_write_payment_proof(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bookings b
                  where b.id = public.payment_proof_booking(p_name) and b.customer_id = auth.uid()
                    and not b.walk_in and b.advance_paise > 0
                    and b.status in ('held','awaiting_payment') and b.expires_at > now())
$$;

create function public.can_read_payment_proof(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bookings b
                  where b.id = public.payment_proof_booking(p_name)
                    and (b.customer_id = auth.uid() or public.manages_hall(b.hall_id) or public.is_admin()))
$$;

revoke all on function public.can_read_payment_qr(text), public.payment_proof_booking(text),
  public.can_write_payment_proof(text), public.can_read_payment_proof(text) from public, anon;
grant execute on function public.can_read_payment_qr(text), public.payment_proof_booking(text),
  public.can_write_payment_proof(text), public.can_read_payment_proof(text) to authenticated, service_role;

create policy payment_proofs_select on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and public.can_read_payment_proof(name));
create policy payment_proofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and public.can_write_payment_proof(name));
