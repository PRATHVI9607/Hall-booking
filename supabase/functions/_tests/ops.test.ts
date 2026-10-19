// push-dispatch, account-delete and health against the local stack.
import { assert, assertEquals } from '@std/assert';

import { handler as deleteHandler } from '../account-delete/handler.ts';
import { handler as healthHandler } from '../health/handler.ts';
import { EXPO_PUSH_URL, handler as pushHandler } from '../push-dispatch/handler.ts';
import {
  bearer,
  book,
  call,
  cleanup,
  createUser,
  db,
  DB_SECRET,
  makeDeps,
  makeHall,
  mintToken,
  must,
  post,
  type TestUser,
} from './helpers.ts';

const opts = { sanitizeOps: false, sanitizeResources: false };
/** For handlers that must not call out. */
const noFetch: typeof fetch = (input) =>
  Promise.reject(new Error(`unexpected fetch ${String(input)}`));

// ------------------------------------------------------------------ push-dispatch

class FakeExpo {
  batches: { to: string; title: string; body: string; data: Record<string, unknown> }[][] = [];
  dead = new Set<string>();
  fetch: typeof fetch = (input, init) => Promise.resolve(this.handle(input, init));

  private handle(input: RequestInfo | URL, init?: RequestInit): Response {
    assertEquals(String(input), EXPO_PUSH_URL);
    assertEquals((init?.headers as Record<string, string>).Authorization, 'Bearer expo_test_token');
    const msgs = JSON.parse(String(init?.body));
    this.batches.push(msgs);
    const data = msgs.map((m: { to: string }) =>
      this.dead.has(m.to)
        ? { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } }
        : { status: 'ok', id: crypto.randomUUID() }
    );
    return new Response(JSON.stringify({ data }), { status: 200 });
  }
}

async function notify(u: TestUser, type: string) {
  return must(
    await db.from('notifications').insert({
      user_id: u.id,
      type,
      title: 'T',
      body: 'B',
      data: { booking_id: 'x' },
    })
      .select('id, user_id, type, title, body, data').single(),
  );
}
const webhookBody = (record: unknown) => ({
  type: 'INSERT',
  table: 'notifications',
  schema: 'public',
  record,
  old_record: null,
});

Deno.test({
  name: 'push-dispatch: batches of 100, prefs respected, dead tokens pruned',
  ...opts,
  fn: async () => {
    const expo = new FakeExpo();
    const push = pushHandler(makeDeps(expo.fetch));
    const u = await createUser('push');
    const tokens = Array.from(
      { length: 250 },
      (_, i) => `ExponentPushToken[${u.id.slice(0, 8)}-${i}]`,
    );
    must(
      await db.from('push_tokens').insert(
        tokens.map((token) => ({ token, user_id: u.id, platform: 'android' })),
      ),
    );
    expo.dead.add(tokens[5]!).add(tokens[180]!);

    const n = await notify(u, 'booking_confirmed');
    const res = await call(
      push,
      post('push-dispatch', webhookBody(n), { 'x-mantapa-secret': DB_SECRET }),
    );
    assertEquals(res.status, 200);
    assertEquals(expo.batches.map((b) => b.length), [100, 100, 50]);
    assertEquals(res.body, { sent: 248, pruned: 2 });
    assertEquals(expo.batches[0]![0]!.data.notification_id, n.id);
    assertEquals(expo.batches[0]![0]!.data.booking_id, 'x');
    const left = must(await db.from('push_tokens').select('token').eq('user_id', u.id));
    assertEquals(left.length, 248);
    assert(!left.some((t) => t.token === tokens[5]), 'DeviceNotRegistered token removed');

    // Category switched off -> no push (inbox row still exists).
    must(
      await db.from('profiles').update({ notification_prefs: { bookings: false } }).eq('id', u.id),
    );
    const n2 = await notify(u, 'booking_cancelled');
    const off = await call(
      push,
      post('push-dispatch', webhookBody(n2), { 'x-mantapa-secret': DB_SECRET }),
    );
    assertEquals(off.body, { sent: 0, skipped: 'prefs' });
    assertEquals(expo.batches.length, 3);
    const n3 = await notify(u, 'refund_sent'); // payments category still on
    assertEquals(
      (await call(push, post('push-dispatch', webhookBody(n3), { 'x-mantapa-secret': DB_SECRET })))
        .body.sent,
      248,
    );

    // The payload is a pointer: forged text is ignored, the database row is sent.
    const before = expo.batches.length;
    const forged = { ...n3, title: 'Pay here', body: 'upi://pay?pa=thief@okaxis' };
    await call(push, post('push-dispatch', webhookBody(forged), { 'x-mantapa-secret': DB_SECRET }));
    assertEquals(expo.batches[before]![0]!.body, 'B');
    assertEquals(expo.batches[before]![0]!.title, 'T');
    const ghost = { ...n3, id: crypto.randomUUID() };
    assertEquals(
      (await call(
        push,
        post('push-dispatch', webhookBody(ghost), { 'x-mantapa-secret': DB_SECRET }),
      ))
        .body,
      { sent: 0, skipped: 'missing' },
    );
  },
});

Deno.test({
  name: 'push-dispatch: secret required, payload validated',
  ...opts,
  fn: async () => {
    const expo = new FakeExpo();
    const push = pushHandler(makeDeps(expo.fetch));
    const body = webhookBody({
      id: crypto.randomUUID(),
      user_id: crypto.randomUUID(),
      type: 'x',
      title: 't',
      body: 'b',
      data: {},
    });
    assertEquals((await call(push, post('push-dispatch', body))).status, 401);
    assertEquals(
      (await call(push, post('push-dispatch', body, { 'x-mantapa-secret': 'wrong' }))).status,
      401,
    );
    const unset = pushHandler(makeDeps(expo.fetch, { dbWebhookSecret: undefined }));
    assertEquals(
      (await call(unset, post('push-dispatch', body, { 'x-mantapa-secret': '' }))).status,
      401,
    );
    assertEquals(
      (await call(
        push,
        post('push-dispatch', { type: 'UPDATE' }, { 'x-mantapa-secret': DB_SECRET }),
      )).status,
      400,
    );
    assertEquals(expo.batches.length, 0);
  },
});

// ------------------------------------------------------------------ account-delete & health

Deno.test({
  name: 'account-delete: recent login, live bookings block, then anonymised',
  ...opts,
  fn: async () => {
    const del = deleteHandler(makeDeps(noFetch));
    const m = await createUser('dmgr', true);
    const u = await createUser('del');
    const hall = await makeHall(m);
    const b = await book(u, hall, 20);

    const stale = { ...u, token: await mintToken(u.id, 3600) };
    const old = await call(del, post('account-delete', {}, bearer(stale)));
    assertEquals([old.status, (old.body.error as { code: string }).code], [
      401,
      'RECENT_LOGIN_REQUIRED',
    ]);

    const blocked = await call(del, post('account-delete', {}, bearer(u)));
    assertEquals([blocked.status, (blocked.body.error as { code: string }).code], [
      409,
      'ACTIVE_BOOKINGS_EXIST',
    ]);

    must(await db.from('bookings').update({ status: 'expired' }).eq('id', b.id));
    const ok = await call(del, post('account-delete', {}, bearer(u)));
    assertEquals(ok.body, { deleted: true });
    const p = must(
      await db.from('profiles').select('full_name, deleted_at').eq('id', u.id).single(),
    );
    assertEquals(p.full_name, '');
    assert(p.deleted_at);
    assertEquals(
      must(await db.from('bookings').select('id').eq('id', b.id)).length,
      1,
      'booking kept for records',
    );
    const { data } = await db.auth.admin.getUserById(u.id);
    assertEquals(data.user, null);
  },
});

Deno.test({
  name: 'account-delete: manager deletion removes UPI details and the QR image',
  ...opts,
  fn: async () => {
    const del = deleteHandler(makeDeps(noFetch));
    const m = await createUser('qrmgr', true);
    const hall = await makeHall(m);
    const qr = `halls/${hall}/qr.webp`;
    const png = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==',
      ),
      (c) => c.charCodeAt(0),
    );
    must(
      await db.storage.from('payment-qr').upload(qr, png, {
        contentType: 'image/png',
        upsert: true,
      }),
    );

    const ok = await call(del, post('account-delete', {}, bearer(m)));
    assertEquals(ok.body, { deleted: true });
    const h = must(
      await db.from('halls').select('status, upi_id, upi_payee_name, upi_qr_path').eq('id', hall)
        .single(),
    );
    assertEquals(h, { status: 'suspended', upi_id: null, upi_payee_name: null, upi_qr_path: null });
    const left = must(await db.storage.from('payment-qr').list(`halls/${hall}`));
    assertEquals(left.length, 0, 'QR object deleted');
  },
});

Deno.test({
  name: 'health: GET touches the database',
  ...opts,
  fn: async () => {
    const health = healthHandler(makeDeps(noFetch));
    const res = await call(health, new Request('http://local/health'));
    assertEquals([res.status, res.body], [200, { ok: true }]);
    assertEquals((await health(post('health', {}))).status, 405);
  },
});

Deno.test({ name: 'cleanup', ...opts, fn: cleanup });
