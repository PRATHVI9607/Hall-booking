// POST (user JWT, signed in within the last 10 minutes) -> {deleted:true} (PRD §14.2).
// prepare_account_deletion() refuses while bookings are live, a payment is being verified or a
// refund is open, takes the user's halls off the market and clears their UPI details; the QR
// images are then deleted from storage. Deleting the auth user anonymises the profile
// (handle_deleted_user) while bookings, payments and refunds stay for statutory retention.
import { jwtClaims, rateLimit, requireUser } from '../_shared/auth.ts';
import { type Deps, rpc } from '../_shared/deps.ts';
import { HttpError, json, serveJson } from '../_shared/http.ts';

export const RECENT_LOGIN_S = 10 * 60;

/** Latest sign-in time from the JWT `amr` claim (kept across token refreshes). */
export function lastSignInAt(claims: Record<string, unknown>): number | null {
  const amr = Array.isArray(claims.amr) ? claims.amr : [];
  const ts = amr
    .map((
      a,
    ) => (a && typeof a === 'object' ? Number((a as { timestamp?: unknown }).timestamp) : NaN))
    .filter((n) => Number.isFinite(n));
  return ts.length ? Math.max(...ts) : null;
}

export function handler(deps: Deps) {
  return serveJson('POST', async (req) => {
    const user = await requireUser(req, deps);
    await rateLimit(deps, user.id, 'account-delete', 5);

    const signedIn = lastSignInAt(jwtClaims(user.jwt));
    if (signedIn === null || Date.now() / 1000 - signedIn > RECENT_LOGIN_S) {
      throw new HttpError('RECENT_LOGIN_REQUIRED', {
        message: 'Sign in again to delete your account.',
      });
    }

    let qrPaths: string[] = [];
    try {
      const prepared = await rpc<{ qr_paths: string[] }>(deps, 'prepare_account_deletion', {
        p_user_id: user.id,
      });
      qrPaths = prepared.qr_paths ?? [];
    } catch (err) {
      if (err instanceof HttpError && err.code === 'INVALID_STATUS') {
        throw new HttpError('ACTIVE_BOOKINGS_EXIST', {
          message: 'Cancel or finish your active bookings before deleting your account.',
        });
      }
      throw err;
    }
    if (qrPaths.length) {
      // The rows no longer point at them; a failed delete leaves an orphan, never a leak.
      const { error: qrError } = await deps.db.storage.from('payment-qr').remove(qrPaths);
      if (qrError) console.error('account-delete: QR cleanup failed', qrError);
    }
    const { error } = await deps.db.auth.admin.deleteUser(user.id);
    if (error) throw new HttpError('UNKNOWN', { cause: error });
    return json({ deleted: true });
  });
}
