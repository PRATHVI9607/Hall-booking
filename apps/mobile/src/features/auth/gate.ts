import { router } from 'expo-router';

import { useAuthStore } from '@/stores/auth';

/**
 * Booking needs a signed-in, email-verified account; browsing doesn't (PRD §4.2, §12.3).
 * Returns true when the user may continue; otherwise opens sign-in or verify-email, which
 * come back to `next` (the same booking step) when done.
 */
export function ensureCanBook(next: string): boolean {
  const { session, user } = useAuthStore.getState();
  if (!session) {
    router.push({ pathname: '/sign-in', params: { next } });
    return false;
  }
  if (!user?.email_confirmed_at) {
    router.push({ pathname: '/verify-email', params: { next } });
    return false;
  }
  return true;
}

/** Only in-app paths are allowed as a return target. */
export function safeNext(next: unknown): string {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//')
    ? next
    : '/explore';
}

/** Leaves the auth screens for `next` (replacing them, so Back doesn't return to sign-in). */
export function finishAuth(next: unknown) {
  router.replace(safeNext(next) as never);
}
