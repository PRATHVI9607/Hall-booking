// Smoke tests through the real Edge Runtime + gateway. Skipped unless the functions are served:
//   supabase functions serve --env-file supabase/functions/_tests/test.env
import { assertEquals } from '@std/assert';

import { cfg } from './helpers.ts';

const base = `${cfg.url}/functions/v1`;
const served = await fetch(`${base}/health`, { signal: AbortSignal.timeout(20_000) })
  .then(async (r) => (await r.text(), r.status === 200))
  .catch(() => false);
const opts = { ignore: !served, sanitizeOps: false, sanitizeResources: false };

async function status(path: string, init: RequestInit = {}): Promise<[number, unknown]> {
  const res = await fetch(`${base}/${path}`, init);
  const text = await res.text();
  try {
    return [res.status, JSON.parse(text)];
  } catch {
    return [res.status, text];
  }
}

Deno.test({
  name: 'served: health',
  ...opts,
  fn: async () => {
    assertEquals(await status('health'), [200, { ok: true }]);
  },
});

Deno.test({
  name: 'served: user functions reject calls without a JWT',
  ...opts,
  fn: async () => {
    for (
      const fn of ['account-delete']
    ) {
      const [code] = await status(fn, { method: 'POST', body: '{}' });
      assertEquals(code, 401, fn);
    }
    // A valid anon key is not a user.
    const [code, body] = await status('account-delete', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.anonKey}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    assertEquals([code, (body as { error: { code: string } }).error.code], [401, 'AUTH_REQUIRED']);
  },
});

Deno.test({
  name: 'served: secret-protected functions fail closed',
  ...opts,
  fn: async () => {
    assertEquals(
      (await status('push-dispatch', {
        method: 'POST',
        body: '{}',
        headers: { 'x-mantapa-secret': 'nope' },
      }))[0],
      401,
    );
    assertEquals((await status('push-dispatch', { method: 'POST', body: '{}' }))[0], 401);
  },
});
