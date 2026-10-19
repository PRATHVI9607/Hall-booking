import { bookingSegment } from './segments';

const now = Date.parse('2026-11-14T10:00:00Z');
const later = '2026-11-20T10:00:00Z';
const earlier = '2026-11-10T10:00:00Z';

describe('bookingSegment', () => {
  it.each([
    [{ status: 'confirmed', ends_at: later, expires_at: null }, 'upcoming'],
    [{ status: 'confirmed', ends_at: earlier, expires_at: null }, 'past'],
    [{ status: 'completed', ends_at: earlier, expires_at: null }, 'past'],
    [{ status: 'held', ends_at: later, expires_at: '2026-11-14T10:05:00Z' }, 'pending'],
    [{ status: 'held', ends_at: later, expires_at: '2026-11-14T09:59:00Z' }, 'cancelled'],
    [{ status: 'pending_approval', ends_at: later, expires_at: later }, 'pending'],
    [{ status: 'awaiting_payment', ends_at: later, expires_at: later }, 'pending'],
    [{ status: 'payment_submitted', ends_at: later, expires_at: null }, 'pending'],
    [{ status: 'cancelled', ends_at: later, expires_at: null }, 'cancelled'],
    [{ status: 'rejected', ends_at: later, expires_at: null }, 'cancelled'],
    [{ status: 'expired', ends_at: later, expires_at: earlier }, 'cancelled'],
  ] as const)('%o → %s', (b, segment) => {
    expect(bookingSegment(b, now)).toBe(segment);
  });
});
