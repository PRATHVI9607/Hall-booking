import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import '@/i18n';
import en from '@/i18n/en.json';

import type { ManagerBookingDetail } from '../api';
import { blockRange } from '../ranges';
import { ManagerBookingView } from '../booking-detail';
import { PaymentVerifyList, RefundSendList, RefundSentSheetContent } from '../payment-verify';
import { ReasonSheetContent } from '../reason-sheet';
import { RequestCard } from '../request-card';
import type { ManagerBooking } from '../types';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/components/ui/toast', () => ({
  toast: Object.assign(jest.fn(), { error: jest.fn() }),
}));
jest.mock('@/components/ui/sheet', () => ({ Sheet: () => null }));
// The viewer pulls in gesture-handler worklets, which do not run under Jest.
jest.mock('@/features/payments/proof-viewer', () => ({ ProofViewer: () => null }));
const mockConfirm = jest.fn();
jest.mock('@/features/payments/hooks', () => ({
  useConfirmPayment: () => ({ mutate: mockConfirm, isPending: false }),
  useRejectPayment: () => ({ mutate: jest.fn(), isPending: false }),
  useMarkRefundSent: () => ({ mutate: jest.fn(), isPending: false }),
  useSignedUrl: () => ({}),
}));

const booking: ManagerBooking = {
  id: 'b1',
  code: 'MNT-7KQ2-9F',
  hall_id: 'h1',
  hall_name: 'Town Hall',
  starts_at: '2026-11-14T12:30:00Z',
  ends_at: '2026-11-14T17:30:00Z',
  status: 'pending_approval',
  expires_at: '2026-10-18T14:05:00Z',
  event_type: 'Wedding',
  guest_count: 250,
  contact_name: 'Asha Rao',
  contact_phone: null,
  notes: 'Need the stage decorated',
  total_paise: 2650000,
  advance_paise: 795000,
  balance_paise: 1855000,
  balance_due_at: '2026-11-07T18:30:00Z',
  balance_paid: false,
  balance_paid_at: null,
  cancel_reason: null,
  walk_in: false,
  issue_kind: null,
  issue_note: null,
  created_at: '2026-10-18T10:00:00Z',
};

describe('Requests', () => {
  const now = Date.parse('2026-10-18T10:00:00Z');

  it('shows the reply timer and sends accept/decline for the right request', async () => {
    const onAccept = jest.fn();
    const onDecline = jest.fn();
    await render(
      <RequestCard
        b={booking}
        timezone="Asia/Kolkata"
        now={now}
        showHall={false}
        accepting={false}
        onAccept={onAccept}
        onDecline={onDecline}
        onOpen={jest.fn()}
      />,
    );
    expect(screen.getByText('Reply within 4 h 05 m')).toBeTruthy();
    expect(screen.getByText('Note: Need the stage decorated')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Accept request MNT-7KQ2-9F' }));
    expect(onAccept).toHaveBeenCalledWith(booking);
    await fireEvent.press(screen.getByRole('button', { name: 'Decline request MNT-7KQ2-9F' }));
    expect(onDecline).toHaveBeenCalledWith(booking);
  });

  it('will not decline without a reason', async () => {
    const onConfirm = jest.fn();
    await render(
      <ReasonSheetContent
        title={en.requests.declineTitle}
        label={en.requests.reason}
        suggestions={[en.requests.reasonBooked]}
        confirmLabel={en.requests.declineConfirm}
        danger
        busy={false}
        error={null}
        onConfirm={onConfirm}
        onCancel={jest.fn()}
      />,
    );
    const confirm = screen.getByRole('button', { name: en.requests.declineConfirm });
    await fireEvent.press(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText(en.validation.reasonRequired)).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText(en.requests.reason), '   ');
    await fireEvent.press(confirm);
    expect(onConfirm).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('checkbox', { name: en.requests.reasonBooked }));
    await fireEvent.press(confirm);
    expect(onConfirm).toHaveBeenCalledWith(en.requests.reasonBooked);
  });
});

describe('Manager booking detail', () => {
  const detail = (patch: Partial<ManagerBookingDetail>): ManagerBookingDetail => ({
    ...booking,
    timezone: 'Asia/Kolkata',
    payments: [],
    refunds: [],
    ...patch,
  });

  it('hides the phone until the booking is confirmed, even if one comes back', async () => {
    await render(<ManagerBookingView b={detail({ contact_phone: '+919845012345' })} />);
    expect(screen.queryByText('+919845012345')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Call Asha Rao' })).toBeNull();
    expect(screen.getByText(en.mbooking.phoneHidden)).toBeTruthy();
  });

  it('shows phone, call and money once confirmed', async () => {
    await render(
      <ManagerBookingView
        b={detail({
          status: 'confirmed',
          contact_phone: '+919845012345',
          payments: [
            {
              id: 'p1',
              source: 'customer',
              method: 'upi',
              amount_paise: 795000,
              utr: '123456789012',
              screenshot_path: 'bookings/b1/x.webp',
              status: 'confirmed',
              reject_reason: null,
              review_due_at: '2026-10-19T10:04:00Z',
              created_at: '2026-10-18T10:04:00Z',
              reviewed_at: '2026-10-18T10:05:00Z',
            },
          ],
        })}
      />,
    );
    expect(screen.getByText('+919845012345')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Call Asha Rao' })).toBeTruthy();
    expect(screen.getByLabelText('Advance confirmed: ₹7,950')).toBeTruthy();
    expect(screen.getByText('UPI · ₹7,950 · Confirmed · UTR 123456789012')).toBeTruthy();
    expect(screen.getByLabelText('Balance: ₹18,550')).toBeTruthy();
  });
});

describe('Payments to verify', () => {
  const now = Date.parse('2026-10-18T10:00:00Z');
  const item = {
    id: 'p9',
    amount_paise: 795000,
    utr: '123456789012',
    screenshot_path: 'bookings/b1/x.webp',
    created_at: '2026-10-18T09:00:00Z',
    review_due_at: '2026-10-19T09:00:00Z',
    code: 'MNT-7KQ2-9F',
    customerName: 'Asha Rao',
    timezone: 'Asia/Kolkata',
  };

  it('tells the manager to check the bank app before confirming', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<PaymentVerifyList items={[item]} now={now} />);
    expect(screen.getByText(en.verify.warning)).toBeTruthy();
    expect(screen.getByText('123456789012')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm payment for MNT-7KQ2-9F' }));
    const [, body, buttons] = alert.mock.calls[0]!;
    expect(body).toContain('123456789012');
    expect(body).toContain('₹7,950');
    expect(body).toContain('Screenshots can be faked.');
    expect(mockConfirm).not.toHaveBeenCalled();
    buttons!.find((b) => b.text === en.verify.confirm)!.onPress!();
    expect(mockConfirm).toHaveBeenCalledWith('p9', expect.anything());
  });

  it('flags refunds past their 7-day deadline', async () => {
    await render(
      <RefundSendList
        now={now}
        items={[
          {
            id: 'r1',
            amount_paise: 795000,
            customer_upi_id: 'asha@okaxis',
            due_by: '2026-10-17T10:00:00Z',
            code: 'MNT-7KQ2-9F',
            customerName: 'Asha Rao',
            timezone: 'Asia/Kolkata',
          },
        ]}
      />,
    );
    expect(screen.getByText('MNT-7KQ2-9F · Overdue since Sat, 17 Oct 2026')).toBeTruthy();
    expect(screen.getByText('asha@okaxis')).toBeTruthy();
  });

  it('marks a refund sent by UPI (UTR required) or in cash (no UTR)', async () => {
    const onConfirm = jest.fn();
    await render(
      <RefundSentSheetContent
        amountPaise={795000}
        busy={false}
        error={null}
        onConfirm={onConfirm}
        onCancel={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: en.refunds.sentConfirm }));
    expect(onConfirm).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText(en.refunds.utr), '1234 5678 9012');
    await fireEvent.press(screen.getByRole('button', { name: en.refunds.sentConfirm }));
    expect(onConfirm).toHaveBeenLastCalledWith('upi', '1234 5678 9012');

    await fireEvent.press(screen.getByRole('checkbox', { name: en.refunds.methodCash }));
    expect(screen.queryByLabelText(en.refunds.utr)).toBeNull();
    expect(screen.getByText(/Hand ₹7,950 to the customer in cash/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: en.refunds.cashConfirm }));
    expect(onConfirm).toHaveBeenLastCalledWith('cash', null);
  });
});

describe('blockRange', () => {
  it('blocks the whole hall-local day', () => {
    expect(blockRange('2026-11-14', true, '', '', 'Asia/Kolkata')).toEqual({
      startIso: '2026-11-13T18:30:00.000Z',
      endIso: '2026-11-14T18:30:00.000Z',
    });
  });
  it('checks part-day times', () => {
    expect(blockRange('2026-11-14', false, '09:00', '13:30', 'Asia/Kolkata')).toEqual({
      startIso: '2026-11-14T03:30:00.000Z',
      endIso: '2026-11-14T08:00:00.000Z',
    });
    expect(blockRange('2026-11-14', false, '13:00', '09:00', 'Asia/Kolkata')).toEqual({
      error: 'validation.endAfterStart',
    });
    expect(blockRange('2026-11-14', false, '9am', '13:00', 'Asia/Kolkata')).toEqual({
      error: 'validation.time',
    });
  });
});
