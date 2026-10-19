import { describe, expect, it } from 'vitest';

import { notificationCategory, pushAllowed } from './notifications.ts';

describe('notification preferences', () => {
  it('maps SQL notification types to categories', () => {
    expect(notificationCategory('booking_confirmed')).toBe('bookings');
    expect(notificationCategory('refund_sent')).toBe('payments');
    expect(notificationCategory('event_reminder')).toBe('reminders');
    expect(notificationCategory('admin_payment_review')).toBe('account');
  });

  it('allows push unless the category is switched off', () => {
    expect(pushAllowed({}, 'booking_confirmed')).toBe(true);
    expect(pushAllowed(null, 'booking_confirmed')).toBe(true);
    expect(pushAllowed({ bookings: false }, 'booking_confirmed')).toBe(false);
    expect(pushAllowed({ bookings: false }, 'refund_sent')).toBe(true);
    expect(pushAllowed({ payments: true }, 'refund_sent')).toBe(true);
    expect(pushAllowed(['bookings'], 'booking_confirmed')).toBe(true);
  });
});
