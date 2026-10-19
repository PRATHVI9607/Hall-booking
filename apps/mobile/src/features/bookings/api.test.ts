import { getBooking } from './api';

const mockMaybeSingle = jest.fn();
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => mockMaybeSingle() }) }) }),
  },
}));

describe('getBooking', () => {
  it('returns refunds as an array: PostgREST embeds the unique refunds row as an object or null', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: 'b1', refunds: null }, error: null });
    expect((await getBooking('b1'))?.refunds).toEqual([]);

    const refund = { id: 'r1', amount_paise: 1147500, status: 'due' };
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: 'b1', refunds: refund }, error: null });
    expect((await getBooking('b1'))?.refunds).toEqual([refund]);
  });

  it('returns null when the booking is not visible', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    expect(await getBooking('nope')).toBeNull();
  });
});
