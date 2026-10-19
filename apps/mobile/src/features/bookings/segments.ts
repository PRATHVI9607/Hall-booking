import type { BookingListItem } from './types';

export type Segment = 'upcoming' | 'pending' | 'past' | 'cancelled';
export const SEGMENTS: Segment[] = ['upcoming', 'pending', 'past', 'cancelled'];

/** Which Bookings tab segment a booking belongs to (PRD §4.1). */
export function bookingSegment(
  b: Pick<BookingListItem, 'status' | 'ends_at' | 'expires_at'>,
  now: number = Date.now(),
): Segment {
  switch (b.status) {
    case 'held':
    case 'pending_approval':
    case 'awaiting_payment':
      // A lapsed hold counts as cancelled even before the expiry job runs.
      return b.expires_at && Date.parse(b.expires_at) <= now ? 'cancelled' : 'pending';
    case 'payment_submitted':
      // Never expires: the hall still has to confirm or reject the payment.
      return 'pending';
    case 'confirmed':
      return Date.parse(b.ends_at) > now ? 'upcoming' : 'past';
    case 'completed':
      return 'past';
    default:
      return 'cancelled';
  }
}
