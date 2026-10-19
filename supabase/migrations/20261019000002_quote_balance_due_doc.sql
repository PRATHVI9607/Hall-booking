-- Documents the balance due date rule in compute_quote (migrations are append-only, so as a comment).
comment on function public.compute_quote(public.halls, public.slot_rules, timestamptz, timestamptz) is
  'Exact quote in integer paise. balance_due_at = event start minus halls.balance_due_days_before, '
  'clamped to be never before now() (the booking is created now, so a due date can never precede '
  'creation; events closer than the lead time are due immediately). Callers only quote future '
  'slots, so the date is also never after the event start. Null when nothing is left to pay.';
