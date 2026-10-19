import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { ReasonSheetContent } from '@/features/manage/reason-sheet';
import { useBookingPaymentActions } from '@/features/payments/hooks';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatINR, formatTime } from '@/lib/format';
import { useIsOnline } from '@/lib/network';

import type { BookingDetail } from './types';

type Mode = 'dispute' | 'upi' | 'notReceived';

/**
 * Customer view of the advance payment(s), the refund and any dispute (PRD §6), with the
 * actions the customer has: report a rejected payment, name the refund UPI ID, confirm or
 * deny that a sent refund arrived.
 */
export function PaymentSection({ b, tz }: { b: BookingDetail; tz: string }) {
  const { t } = useTranslation();
  const online = useIsOnline();
  const actions = useBookingPaymentActions(b.id);
  const sheet = useRef<BottomSheetModal>(null);
  const [mode, setMode] = useState<Mode>('dispute');
  const [sheetError, setSheetError] = useState<string | null>(null);
  const refund = b.refunds[0] ?? null;
  const openDispute = b.payment_disputes.find(
    (d) => d.kind === 'payment_rejected' && !d.resolved_at,
  );
  const canDispute =
    b.payments.some((p) => p.status === 'rejected') &&
    !b.payment_disputes.some((d) => d.kind === 'payment_rejected');

  const open = (m: Mode) => {
    setMode(m);
    setSheetError(null);
    sheet.current?.present();
  };
  const done = (message: string) => () => {
    sheet.current?.dismiss();
    toast(message);
  };
  const onError = (err: unknown) => setSheetError(errorMessage(err));
  const confirm = (text: string) => {
    if (!online) return setSheetError(errorMessage('NETWORK_OFFLINE'));
    if (mode === 'dispute') {
      actions.dispute.mutate(text, { onSuccess: done(t('booking.disputeSent')), onError });
    } else if (mode === 'upi' && refund) {
      actions.setUpi.mutate(
        { refundId: refund.id, upiId: text },
        { onSuccess: done(t('booking.refundUpiSaved')), onError },
      );
    } else if (refund) {
      actions.confirmRefund.mutate(
        { refundId: refund.id, received: false, note: text },
        { onSuccess: done(t('booking.refundReported')), onError },
      );
    }
  };
  const busy =
    actions.dispute.isPending || actions.setUpi.isPending || actions.confirmRefund.isPending;

  const rows = [...b.payments].sort((x, y) => x.created_at.localeCompare(y.created_at));
  return (
    <View className="gap-3">
      {rows.length === 0 ? <Text tone="muted">{t('booking.noPayments')}</Text> : null}
      {rows.map((p) => {
        const at = p.reviewed_at ?? p.created_at;
        return (
          <View key={p.id} className="border-b border-line py-2" accessible>
            <View className="flex-row justify-between">
              <Text variant="secondary" className="font-semibold">
                {t('booking.paymentKind.advance')}
              </Text>
              <Text variant="secondary" style={{ fontVariant: ['tabular-nums'] }}>
                {formatINR(p.amount_paise)}
              </Text>
            </View>
            <Text variant="caption" tone="muted">
              {[
                t(`booking.method.${p.method}`),
                t(`paymentStatus.${p.status}`),
                `${formatDate(at, tz)}, ${formatTime(at, tz)}`,
              ].join(' · ')}
            </Text>
            {p.utr ? (
              <Text variant="caption" tone="muted" selectable>
                {t('booking.utrLine', { utr: p.utr })}
              </Text>
            ) : null}
            {p.reject_reason ? (
              <Text variant="caption" tone="danger">
                {t('booking.rejectReason', { reason: p.reject_reason })}
              </Text>
            ) : null}
          </View>
        );
      })}
      {canDispute ? (
        <Button variant="secondary" label={t('booking.dispute')} onPress={() => open('dispute')} />
      ) : null}
      {openDispute ? (
        <Text variant="secondary" tone="muted">
          {t('booking.disputeOpen')}
        </Text>
      ) : null}
      {b.payment_disputes
        .filter((d) => d.resolution)
        .map((d) => (
          <Text key={d.id} variant="secondary" tone="muted">
            {t('booking.disputeResolved', { resolution: d.resolution })}
          </Text>
        ))}

      {refund ? (
        <Card className="gap-2">
          <Text className="font-semibold">{t('booking.refundTitle')}</Text>
          <Text variant="secondary">
            {t('booking.refundAmount', {
              amount: formatINR(refund.amount_paise),
              status: t(`refundStatus.${refund.status}`),
            })}
          </Text>
          {refund.status === 'due' ? (
            <Text variant="caption" tone="muted">
              {t('booking.refundDueBy', { date: formatDate(refund.due_by, tz) })}
            </Text>
          ) : null}
          {refund.customer_upi_id ? (
            <Text variant="caption" tone="muted">
              {t('booking.refundTo', { upi: refund.customer_upi_id })}
            </Text>
          ) : refund.status === 'due' ? (
            <>
              <Text variant="caption" tone="warn">
                {t('booking.refundNoUpi')}
              </Text>
              <Button
                variant="secondary"
                label={t('booking.refundAddUpi')}
                onPress={() => open('upi')}
              />
            </>
          ) : null}
          {refund.refund_utr ? (
            <Text variant="caption" tone="muted" selectable>
              {t('booking.refundUtr', { utr: refund.refund_utr })}
            </Text>
          ) : refund.method === 'cash' ? (
            <Text variant="caption" tone="muted">
              {t('booking.refundCash')}
            </Text>
          ) : null}
          {refund.status === 'sent' ? (
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  variant="secondary"
                  label={t('booking.refundNotReceived')}
                  onPress={() => open('notReceived')}
                />
              </View>
              <View className="flex-1">
                <Button
                  label={t('booking.refundReceived')}
                  loading={actions.confirmRefund.isPending}
                  onPress={() =>
                    actions.confirmRefund.mutate(
                      { refundId: refund.id, received: true, note: null },
                      {
                        onSuccess: () => toast(t('booking.refundThanks')),
                        onError: (err) => toast.error(errorMessage(err)),
                      },
                    )
                  }
                />
              </View>
            </View>
          ) : null}
        </Card>
      ) : null}

      <Sheet ref={sheet}>
        {mode === 'dispute' ? (
          <ReasonSheetContent
            title={t('booking.disputeTitle')}
            body={t('booking.disputeBody')}
            label={t('booking.disputeNote')}
            placeholder={t('booking.disputePlaceholder')}
            confirmLabel={t('booking.dispute')}
            maxLength={1000}
            busy={busy}
            error={sheetError}
            onCancel={() => sheet.current?.dismiss()}
            onConfirm={confirm}
          />
        ) : mode === 'upi' ? (
          <ReasonSheetContent
            title={t('booking.refundUpiTitle')}
            label={t('cancel.upi')}
            placeholder={t('cancel.upiPlaceholder')}
            confirmLabel={t('booking.refundAddUpi')}
            maxLength={300}
            busy={busy}
            error={sheetError}
            onCancel={() => sheet.current?.dismiss()}
            onConfirm={confirm}
          />
        ) : (
          <ReasonSheetContent
            title={t('booking.refundNotReceivedTitle')}
            body={
              refund?.refund_utr
                ? t('booking.refundNotReceivedBody', { utr: refund.refund_utr })
                : t('booking.refundNotReceivedCashBody')
            }
            label={t('booking.refundNote')}
            confirmLabel={t('booking.refundNotReceived')}
            danger
            maxLength={1000}
            busy={busy}
            error={sheetError}
            onCancel={() => sheet.current?.dismiss()}
            onConfirm={confirm}
          />
        )}
      </Sheet>
    </View>
  );
}
