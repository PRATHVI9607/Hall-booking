import { useBookingDraft } from '@/stores/booking-draft';
import { supabase } from '@/lib/supabase';
import en from '@/i18n/en.json';
import { errorMessage } from '@/lib/errors';

import { createBooking } from './api';
import { toDayView } from './availability';
import { formatCountdown } from './hold-countdown';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
const rpc = supabase.rpc as jest.Mock;

const slotA = {
  slotRuleId: 'evening',
  startsAt: '2026-11-14T12:30:00Z',
  endsAt: '2026-11-14T17:30:00Z',
};
const slotB = { ...slotA, slotRuleId: 'morning' };
const event = {
  event_type: 'Wedding',
  guest_count: 250,
  contact_name: 'Asha',
  contact_phone: '9876543210',
};
const draft = () => useBookingDraft.getState();
const book = () => createBooking('hall-1', draft().slot!, event, draft().idempotencyKey!);

describe('booking flow idempotency (PRD §12.3)', () => {
  beforeEach(() => {
    rpc.mockReset();
    draft().reset();
  });

  it('retries create_booking with the same key and keeps the held booking', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Network request failed' } });
    rpc.mockResolvedValue({
      data: { id: 'b1', code: 'MNT-1', status: 'held', expires_at: '2026-11-01T10:10:00Z' },
      error: null,
    });
    draft().startDraft('hall-1');
    draft().selectSlot(slotA);

    await expect(book()).rejects.toBeTruthy();
    const first = await book();
    draft().setBookingId(first.id);
    await book();

    const keys = rpc.mock.calls.map(([, args]) => args.p_idempotency_key);
    expect(new Set(keys).size).toBe(1);
    expect(rpc).toHaveBeenLastCalledWith(
      'create_booking',
      expect.objectContaining({
        p_hall_id: 'hall-1',
        p_slot_rule_id: 'evening',
        p_guests: 250,
        p_notes: '',
      }),
    );
    expect(draft().bookingId).toBe('b1');
  });

  it('starts a new attempt (new key, no held booking) when the slot changes', async () => {
    draft().startDraft('hall-1');
    draft().selectSlot(slotA);
    draft().setBookingId('b1');
    const key = draft().idempotencyKey;
    draft().selectSlot(slotB);
    expect(draft().idempotencyKey).not.toBe(key);
    expect(draft().bookingId).toBeNull();
  });

  it('after SLOT_TAKEN keeps the unused key for the next pick and shows friendly copy', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'SLOT_TAKEN' } });
    draft().startDraft('hall-1');
    draft().selectSlot(slotA);
    const key = draft().idempotencyKey;
    const err = await book().catch((e: unknown) => e);
    expect(errorMessage(err)).toBe(en.errors.SLOT_TAKEN);
    draft().clearSlot();
    draft().selectSlot(slotB);
    expect(draft().idempotencyKey).toBe(key);
  });
});

describe('toDayView', () => {
  const base = { date: '2026-11-14', free: 0, total: 2, closed: false, mult: 1, hourly: [] };

  it('summarises a day for the month grid', () => {
    expect(
      toDayView(
        {
          ...base,
          free: 2,
          sessions: [
            { rule: 'a', status: 'available' },
            { rule: 'b', status: 'available' },
          ],
        },
        '2026-11-01',
      ),
    ).toMatchObject({ status: 'available', bars: ['available', 'available'] });
    expect(
      toDayView(
        {
          ...base,
          free: 1,
          sessions: [
            { rule: 'a', status: 'available' },
            { rule: 'b', status: 'booked' },
          ],
        },
        '2026-11-01',
      ).status,
    ).toBe('few');
    expect(
      toDayView(
        {
          ...base,
          sessions: [
            { rule: 'a', status: 'held' },
            { rule: 'b', status: 'pending' },
          ],
        },
        '2026-11-01',
      ),
    ).toMatchObject({ status: 'pending', bars: ['held', 'pending'] });
    expect(
      toDayView(
        {
          ...base,
          sessions: [
            { rule: 'a', status: 'booked' },
            { rule: 'b', status: 'held' },
          ],
        },
        '2026-11-01',
      ).status,
    ).toBe('booked');
    expect(
      toDayView(
        { ...base, closed: true, sessions: [{ rule: 'a', status: 'closed' }] },
        '2026-11-01',
      ),
    ).toMatchObject({ status: 'closed', bars: [] });
    expect(toDayView({ ...base, free: 2, sessions: [] }, '2026-11-15').status).toBe('past');
    // Within the lead time every session is "past".
    expect(
      toDayView(
        {
          ...base,
          sessions: [
            { rule: 'a', status: 'past' },
            { rule: 'b', status: 'past' },
          ],
        },
        '2026-11-14',
      ).status,
    ).toBe('past');
    expect(
      toDayView(
        {
          ...base,
          total: 1,
          free: 1,
          sessions: [],
          hourly: [{ rule: 'h', free: [['09:00', '22:00']] }],
        },
        '2026-11-01',
      ),
    ).toMatchObject({ status: 'available', bars: ['available'] });
  });
});

it('formats the hold countdown', () => {
  expect(formatCountdown(600)).toBe('10:00');
  expect(formatCountdown(59.9)).toBe('0:59');
  expect(formatCountdown(-5)).toBe('0:00');
  expect(formatCountdown(1800)).toBe('30:00');
  expect(formatCountdown(12 * 3600 - 30)).toBe('11:59:30');
  expect(formatCountdown(3600)).toBe('1:00:00');
});
