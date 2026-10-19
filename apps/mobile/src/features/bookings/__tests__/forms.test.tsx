import { fireEvent, render, screen } from '@testing-library/react-native';

import '@/i18n';
import en from '@/i18n/en.json';

import { CancelSheetContent } from '../cancel-sheet';
import { ReviewForm } from '../review-form';
import type { CancellationQuote } from '../types';

const quote: CancellationQuote = {
  booking_id: 'b1',
  actor_role: 'customer',
  cancellable: true,
  hours_before: 200,
  paid_paise: 795000,
  refund_pct: 50,
  refund_paise: 397500,
  needs_upi: true,
};

const sheet = (q: CancellationQuote | undefined, onConfirm = jest.fn()) =>
  render(
    <CancelSheetContent
      quote={q}
      quoteError={null}
      reason=""
      onReason={jest.fn()}
      refundUpi=""
      onRefundUpi={jest.fn()}
      onConfirm={onConfirm}
      onKeep={jest.fn()}
      busy={false}
      error={null}
    />,
  );

describe('Cancel booking sheet', () => {
  it('shows the exact quoted refund before confirming', async () => {
    const onConfirm = jest.fn();
    await sheet(quote, onConfirm);
    expect(screen.getByText("You'll get ₹3,975 back (50% of the ₹7,950 you paid).")).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel booking' }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it('asks for a refund UPI ID only when a refund is due', async () => {
    await sheet(quote);
    expect(screen.getByLabelText(en.cancel.upi)).toBeTruthy();
    await sheet({ ...quote, refund_pct: 0, refund_paise: 0, needs_upi: false });
    expect(screen.queryByLabelText(en.cancel.upi)).toBeNull();
  });

  it('says plainly when nothing comes back', async () => {
    await sheet({ ...quote, refund_pct: 0, refund_paise: 0, needs_upi: false });
    expect(screen.getByText(/^No refund at this point/)).toBeTruthy();
  });

  it('handles unpaid and no-longer-cancellable bookings', async () => {
    await sheet({ ...quote, paid_paise: 0, refund_paise: 0 });
    expect(screen.getByText(en.cancel.nothingPaid)).toBeTruthy();
    await sheet({ ...quote, cancellable: false });
    expect(screen.getByText(en.cancel.notCancellable)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull();
  });

  it('waits for the quote before offering to cancel', async () => {
    await sheet(undefined);
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull();
  });
});

describe('Review form', () => {
  it('shows the mandatory visibility disclosure (PRD §7)', async () => {
    await render(<ReviewForm onSubmit={jest.fn()} busy={false} error={null} />);
    expect(
      screen.getByText(
        "Ratings of 4–5★ may appear publicly. Ratings of 1–3★ are shared privately with the hall's management to help them improve.",
      ),
    ).toBeTruthy();
  });

  it('needs a rating, then submits it with the trimmed comment', async () => {
    const onSubmit = jest.fn();
    await render(<ReviewForm onSubmit={onSubmit} busy={false} error={null} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Submit review' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(en.review.pickRating)).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: '4 stars' }));
    await fireEvent.changeText(screen.getByLabelText('Comment (optional)'), '  Lovely hall  ');
    await fireEvent.press(screen.getByRole('button', { name: 'Submit review' }));
    expect(onSubmit).toHaveBeenCalledWith({ rating: 4, comment: 'Lovely hall' });
  });
});
