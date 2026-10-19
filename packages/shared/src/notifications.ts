/**
 * Push preference categories (PRD §8). `profiles.notification_prefs` is
 * `{ "<category>": false }` to turn push off for a category; missing keys mean on.
 * The in-app inbox always keeps every notification. Used by the app's settings screen and
 * by the push-dispatch Edge Function.
 */
export const NOTIFICATION_CATEGORIES = [
  'bookings',
  'payments',
  'reminders',
  'reviews',
  'account',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

/** notifications.type (written by SQL) -> preference category. Unknown types -> 'account'. */
const TYPE_CATEGORY: Record<string, NotificationCategory> = {
  booking_request_sent: 'bookings',
  booking_request_received: 'bookings',
  booking_approved: 'bookings',
  booking_rejected: 'bookings',
  booking_confirmed: 'bookings',
  booking_cancelled: 'bookings',
  hold_expired: 'bookings',
  request_expired: 'bookings',
  payment_window_expired: 'bookings',
  payment_submitted: 'payments',
  payment_to_verify: 'payments',
  payment_rejected: 'payments',
  payment_review_reminder: 'payments',
  payment_review_overdue: 'payments',
  refund_due: 'payments',
  refund_upi_added: 'payments',
  refund_sent: 'payments',
  refund_disputed: 'payments',
  refund_overdue: 'payments',
  event_reminder: 'reminders',
  balance_due: 'reminders',
  feedback_invite: 'reviews',
  new_feedback: 'reviews',
};

export function notificationCategory(type: string): NotificationCategory {
  return TYPE_CATEGORY[type] ?? 'account';
}

/** True unless the user switched push off for this notification's category. */
export function pushAllowed(prefs: unknown, type: string): boolean {
  if (prefs == null || typeof prefs !== 'object' || Array.isArray(prefs)) return true;
  return (prefs as Record<string, unknown>)[notificationCategory(type)] !== false;
}
