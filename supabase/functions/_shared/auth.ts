// Caller identity: user JWT (via Supabase Auth), shared-secret headers, per-user rate limit.
import { safeEqual } from './crypto.ts';
import { type Deps, rpc } from './deps.ts';
import { HttpError } from './http.ts';

export interface Caller {
  id: string;
  jwt: string;
}

/** Verifies the bearer JWT with Supabase Auth (signature, expiry, user still exists). */
export async function requireUser(req: Request, deps: Deps): Promise<Caller> {
  const header = req.headers.get('Authorization') ?? '';
  const jwt = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!jwt) throw new HttpError('AUTH_REQUIRED');
  const { data, error } = await deps.db.auth.getUser(jwt);
  if (error || !data.user) throw new HttpError('AUTH_REQUIRED');
  return { id: data.user.id, jwt };
}

/** PRD §14.1: reject more than `max` requests per minute per user and function. */
export async function rateLimit(
  deps: Deps,
  userId: string,
  bucket: string,
  max = 30,
): Promise<void> {
  const ok = await rpc<boolean>(deps, 'check_rate_limit', {
    p_user: userId,
    p_bucket: bucket,
    p_max_per_minute: max,
  });
  if (!ok) throw new HttpError('RATE_LIMITED');
}

/** Machine callers (pg_net DB webhook) send `x-mantapa-secret`. Fails closed. */
export async function requireSecret(req: Request, expected: string | undefined): Promise<void> {
  const got = req.headers.get('x-mantapa-secret') ?? '';
  if (!expected || !(await safeEqual(got, expected))) throw new HttpError('AUTH_REQUIRED');
}

/** Payload of a JWT already verified by requireUser (no signature check here). */
export function jwtClaims(jwt: string): Record<string, unknown> {
  const part = jwt.split('.')[1] ?? '';
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(
      Math.ceil(part.length / 4) * 4,
      '=',
    );
    return JSON.parse(atob(b64)) as Record<string, unknown>;
  } catch {
    return {};
  }
}
