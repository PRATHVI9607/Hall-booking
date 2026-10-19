import { fireEvent, render, screen } from '@testing-library/react-native';

import '@/i18n';
import en from '@/i18n/en.json';
import { QUOTE } from '@/features/bookings/fixtures';
import type { HallSummary } from '@/features/halls/types';

import { AvailabilityMonth, type MonthDays, monthCells } from '../availability-month';
import { CancellationTiers } from '../cancellation-tiers';
import { HallCard } from '../hall-card';
import { PriceBreakdown } from '../price-breakdown';
import { SlotCard } from '../slot-card';

describe('AvailabilityMonth', () => {
  const days: MonthDays = {
    '2026-11-13': { status: 'past', bars: [], free: 0, total: 2 },
    '2026-11-14': { status: 'few', bars: ['available', 'booked'], free: 1, total: 2 },
    '2026-11-15': { status: 'available', bars: ['available', 'available'], free: 2, total: 2 },
    '2026-11-16': { status: 'closed', bars: [], free: 0, total: 0 },
    '2026-11-17': { status: 'booked', bars: ['booked', 'held'], free: 0, total: 2 },
  };
  const setup = async (selected: string | null = null) => {
    const onSelect = jest.fn();
    await render(
      <AvailabilityMonth
        months={['2026-11', '2026-12']}
        days={{ '2026-11': days }}
        today="2026-11-14"
        selected={selected}
        onSelect={onSelect}
      />,
    );
    return onSelect;
  };

  it('lays out a Monday-first month', () => {
    // 1 Nov 2026 is a Sunday: six blanks first.
    expect(monthCells('2026-11').slice(0, 7)).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      '2026-11-01',
    ]);
    expect(monthCells('2026-02')).toHaveLength(28 + 6);
  });

  it('labels each day with its status in words, and today', async () => {
    await setup();
    expect(
      screen.getByLabelText('Saturday, 14 November, today, Few left, 1 of 2 free'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Sunday, 15 November, Available, 2 of 2 free')).toBeTruthy();
    expect(screen.getByLabelText('Monday, 16 November, Closed')).toBeTruthy();
    expect(screen.getByLabelText('Tuesday, 17 November, Booked')).toBeTruthy();
    expect(screen.getByLabelText('Friday, 13 November, Not bookable')).toBeTruthy();
    // Days not loaded yet say so instead of guessing.
    expect(screen.getByLabelText('Monday, 30 November, Loading')).toBeTruthy();
  });

  it('selects free days only', async () => {
    const onSelect = await setup();
    await fireEvent.press(screen.getByLabelText(/^Sunday, 15 November/));
    expect(onSelect).toHaveBeenCalledWith('2026-11-15');
    for (const day of [/^Friday, 13 November/, /^Monday, 16 November/, /^Tuesday, 17 November/]) {
      const cell = screen.getByLabelText(day);
      expect(cell).toBeDisabled();
      await fireEvent.press(cell);
    }
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('marks the selected day and shows the legend in words', async () => {
    await setup('2026-11-15');
    expect(screen.getByLabelText(/^Sunday, 15 November/)).toBeSelected();
    expect(screen.getByLabelText(/^Saturday, 14 November/)).not.toBeSelected();
    for (const label of Object.values(en.calendar.status).filter((l) => l !== 'Not bookable')) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.getByText('November 2026')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled();
  });
});

describe('PriceBreakdown', () => {
  it('renders the quote exactly, in Indian rupees', async () => {
    await render(<PriceBreakdown quote={QUOTE} timezone="Asia/Kolkata" />);
    expect(screen.getByLabelText('Evening session, ₹25,000')).toBeTruthy();
    expect(screen.getByLabelText('Cleaning, ₹1,500')).toBeTruthy();
    expect(screen.getByLabelText('Total, ₹26,500')).toBeTruthy();
    expect(screen.getByLabelText('Advance due now, ₹7,950')).toBeTruthy();
    expect(
      screen.getByLabelText('Balance, ₹18,550. Due by Sun, 8 Nov 2026 · pay at the hall'),
    ).toBeTruthy();
    expect(screen.getByLabelText(/^Refundable deposit, ₹5,000/)).toBeTruthy();
    // Zero tax and discount lines are left out.
    expect(screen.queryByText(/Tax/)).toBeNull();
    expect(screen.queryByText('Discount')).toBeNull();
  });

  it('shows tax, discount and paise when present', async () => {
    await render(
      <PriceBreakdown
        quote={{
          ...QUOTE,
          discount: 10000,
          tax: { percent: 18, amount: 475200 },
          total: 3115200,
          advance: 934600,
          balance: 2180650,
          balance_due_at: null,
          deposit: { amount: 0, collect: 'none' },
        }}
        timezone="Asia/Kolkata"
        context="booking"
      />,
    );
    expect(screen.getByLabelText('Discount, -₹100')).toBeTruthy();
    expect(screen.getByLabelText('Tax (18%), ₹4,752')).toBeTruthy();
    expect(screen.getByLabelText('Advance, ₹9,346')).toBeTruthy();
    expect(screen.getByLabelText('Balance, ₹21,806.50. pay at the hall')).toBeTruthy();
    expect(screen.queryByText('Refundable deposit')).toBeNull();
  });
});

describe('CancellationTiers', () => {
  it('describes tiers in plain words, longest notice first', async () => {
    await render(
      <CancellationTiers
        tiers={[
          { min_hours_before: 0, refund_pct: 0 },
          { min_hours_before: 720, refund_pct: 100 },
          { min_hours_before: 36, refund_pct: 50 },
        ]}
      />,
    );
    expect(screen.getByLabelText('30 days or more before the event: Full refund')).toBeTruthy();
    expect(screen.getByLabelText('36 hours to 30 days before: 50% refund')).toBeTruthy();
    expect(screen.getByLabelText('Less than 36 hours before: No refund')).toBeTruthy();
  });
});

describe('HallCard', () => {
  const hall: HallSummary = {
    id: 'h1',
    slug: null,
    name: 'Sri Krishna Convention Hall',
    locality: 'Car Street',
    city: 'Udupi',
    min_guests: 100,
    max_guests: 800,
    from_price_paise: 2500000,
    price_unit: 'session',
    rating_avg: 4.6,
    rating_count: 12,
    requires_approval: false,
    cover: null,
    distance_km: null,
    next_free_date: '2026-11-14',
  };

  it('formats price, capacity, rating and next free date', async () => {
    const onPress = jest.fn();
    await render(<HallCard hall={hall} onPress={onPress} />);
    expect(screen.getByText('from ₹25,000 / session')).toBeTruthy();
    expect(screen.getByText('100–800 guests')).toBeTruthy();
    expect(screen.getByText('4.6 (12)')).toBeTruthy();
    expect(screen.getByText('Next free: Sat, 14 Nov')).toBeTruthy();
    const card = screen.getByRole('button', {
      name: /^Sri Krishna Convention Hall, Car Street, Udupi/,
    });
    expect(card.props.accessibilityLabel).toContain('Public rating 4.6 from 12 reviews');
    await fireEvent.press(card);
    expect(onPress).toHaveBeenCalledWith('h1');
  });

  it('handles hourly halls, no ratings and no free dates', async () => {
    await render(
      <HallCard
        hall={{
          ...hall,
          min_guests: null,
          price_unit: 'hour',
          from_price_paise: 150050,
          rating_avg: null,
          rating_count: 0,
          next_free_date: null,
          requires_approval: true,
        }}
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText('from ₹1,500.50 / hour')).toBeTruthy();
    expect(screen.getByText('Up to 800 guests')).toBeTruthy();
    expect(screen.getByText('New')).toBeTruthy();
    expect(screen.getByText('No free dates soon')).toBeTruthy();
    expect(screen.getByText('Request to book · manager approves')).toBeTruthy();
  });
});

describe('SlotCard', () => {
  it('is selectable only when available and says why not', async () => {
    const onPress = jest.fn();
    await render(
      <SlotCard
        label="Evening"
        timeRange="6:00 pm – 11:00 pm"
        price="₹25,000"
        status="held"
        selected={false}
        onPress={onPress}
      />,
    );
    const card = screen.getByRole('radio');
    expect(card).toBeDisabled();
    expect(screen.getByText('On hold')).toBeTruthy();
    await fireEvent.press(card);
    expect(onPress).not.toHaveBeenCalled();
  });
});
