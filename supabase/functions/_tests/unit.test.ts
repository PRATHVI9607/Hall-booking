// Pure unit tests (no database): crypto, error contract, JWT helpers.
import { assert, assertEquals, assertFalse, assertRejects } from '@std/assert';

import { lastSignInAt } from '../account-delete/handler.ts';
import { jwtClaims } from '../_shared/auth.ts';
import { safeEqual } from '../_shared/crypto.ts';
import { dbError, HttpError, json, parseBody, serveJson } from '../_shared/http.ts';
import { z } from 'zod';

Deno.test('safeEqual compares full strings', async () => {
  assert(await safeEqual('s3cret', 's3cret'));
  assertFalse(await safeEqual('s3cret', 's3cre'));
  assertFalse(await safeEqual('', 's3cret'));
});

Deno.test('error contract: codes from packages/shared, statuses, SQL errors', async () => {
  const res = serveJson('POST', () => Promise.reject(new HttpError('SLOT_TAKEN')));
  const r = await res(new Request('http://x', { method: 'POST' }));
  assertEquals(r.status, 409);
  assertEquals(await r.json(), {
    error: { code: 'SLOT_TAKEN', message: 'This slot was just booked. Pick another time.' },
  });

  const boom = serveJson('POST', () => Promise.reject(new Error('secret detail')));
  const r2 = await boom(new Request('http://x', { method: 'POST' }));
  assertEquals(r2.status, 500);
  assertEquals((await r2.json()).error.code, 'UNKNOWN');

  const get = await res(new Request('http://x', { method: 'GET' }));
  assertEquals(get.status, 405);
  await get.body?.cancel();
  const opt = await res(new Request('http://x', { method: 'OPTIONS' }));
  assertEquals(opt.status, 200);
  await opt.body?.cancel();

  assertEquals(dbError({ code: 'P0001', message: 'HOLD_EXPIRED' }).code, 'HOLD_EXPIRED');
  assertEquals(dbError({ code: 'P0001', message: 'NOT_A_CODE' }).code, 'UNKNOWN');
  assertEquals(dbError({ code: '42501', message: 'permission denied' }).code, 'UNKNOWN');
  await json({}).body?.cancel();
});

Deno.test('parseBody rejects bad JSON and schema mismatches', async () => {
  const S = z.object({ a: z.number() });
  const req = (b: string) => new Request('http://x', { method: 'POST', body: b });
  assertEquals(await parseBody(req('{"a":1}'), S), { a: 1 });
  await assertRejects(() => parseBody(req('{'), S), HttpError);
  await assertRejects(() => parseBody(req('{"a":"1"}'), S), HttpError);
});

Deno.test('JWT claims and recent sign-in from amr', () => {
  const payload = btoa(
    JSON.stringify({
      sub: 'u',
      amr: [{ method: 'password', timestamp: 100 }, { method: 'totp', timestamp: 200 }],
    }),
  )
    .replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const claims = jwtClaims(`h.${payload}.s`);
  assertEquals(claims.sub, 'u');
  assertEquals(lastSignInAt(claims), 200);
  assertEquals(lastSignInAt({}), null);
  assertEquals(jwtClaims('garbage'), {});
});
