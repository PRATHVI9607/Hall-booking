import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import Timer from 'lucide-react-native/icons/timer';
import TriangleAlert from 'lucide-react-native/icons/triangle-alert';
import { useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import type { PaymentToVerify, RefundMethod, RefundToSend } from '@/features/payments/api';
import { CopyRow } from '@/features/payments/copy-row';
import { useConfirmPayment, useMarkRefundSent, useRejectPayment } from '@/features/payments/hooks';
import { ProofViewer } from '@/features/payments/proof-viewer';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatINR, formatTime } from '@/lib/format';
import { useIsOnline } from '@/lib/network';
import { useColors } from '@/theme/hooks';

import { timeLeft } from './format';
import { ReasonSheetContent } from './reason-sheet';

/** One submitted UPI payment, as the manager checks it. */
export type VerifyItem = {
  id: string;
  amount_paise: number;
  utr: string;
  screenshot_path: string | null;
  created_at: string;
  review_due_at: string;
  code: string;
  customerName: string;
  timezone: string;
};

/**
 * Payments waiting for the manager (PRD §6): amount, UTR, screenshot viewer, Confirm / Reject.
 * Every confirm path says to check the bank app: screenshots can be faked.
 */
export function PaymentVerifyList({ items, now }: { items: VerifyItem[]; now: number }) {
  const { t } = useTranslation();
  const c = useColors();
  const online = useIsOnline();
  const confirm = useConfirmPayment();
  const reject = useRejectPayment();
  const sheet = useRef<BottomSheetModal>(null);
  const [rejecting, setRejecting] = useState<VerifyItem | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<VerifyItem | null>(null);

  const onConfirm = (p: VerifyItem) =>
    Alert.alert(
      t('verify.confirmTitle'),
      t('verify.confirmBody', { utr: p.utr, amount: formatINR(p.amount_paise) }),
      [
        { text: t('common.notNow'), style: 'cancel' },
        {
          text: t('verify.confirm'),
          onPress: () => {
            if (!online) return void toast.error(errorMessage('NETWORK_OFFLINE'));
            confirm.mutate(p.id, {
              onSuccess: () => toast(t('verify.confirmed', { name: p.customerName })),
              onError: (err) => toast.error(errorMessage(err)),
            });
          },
        },
      ],
    );

  return (
    <View>
      {items.map((p) => {
        const overdue = Date.parse(p.review_due_at) <= now;
        return (
          <View key={p.id} className="mb-3 gap-2 rounded-card border border-line bg-surface p-4">
            <Text className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>
              {t('verify.amount', { amount: formatINR(p.amount_paise), name: p.customerName })}
            </Text>
            <Text variant="caption" tone="muted">
              {[
                p.code,
                t('verify.submitted', {
                  date: `${formatDate(p.created_at, p.timezone)}, ${formatTime(p.created_at, p.timezone)}`,
                }),
              ].join(' · ')}
            </Text>
            <CopyRow label={t('pay.utr')} value={p.utr} />
            <View
              className={`flex-row items-center gap-2 self-start rounded-badge px-2 py-1 ${overdue ? 'bg-danger/10' : 'bg-info/10'}`}
              accessible
            >
              <Timer color={overdue ? c.danger : c.info} size={14} />
              <Text variant="caption" className="font-semibold">
                {overdue
                  ? t('verify.overdue')
                  : t('verify.replyWithin', { time: timeLeft(p.review_due_at, now) ?? '' })}
              </Text>
            </View>
            <View className="flex-row gap-2 rounded-input bg-warn/10 p-3" accessible>
              <TriangleAlert color={c.warn} size={16} />
              <Text variant="caption" className="flex-1">
                {t('verify.warning')}
              </Text>
            </View>
            {p.screenshot_path ? (
              <Button
                variant="ghost"
                label={t('verify.screenshot')}
                onPress={() => setViewing(p)}
              />
            ) : null}
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  variant="secondary"
                  label={t('verify.reject')}
                  accessibilityLabel={t('verify.rejectFor', { code: p.code })}
                  disabled={confirm.isPending}
                  onPress={() => {
                    setRejecting(p);
                    setSheetError(null);
                    sheet.current?.present();
                  }}
                />
              </View>
              <View className="flex-1">
                <Button
                  label={t('verify.confirm')}
                  accessibilityLabel={t('verify.confirmFor', { code: p.code })}
                  loading={confirm.isPending && confirm.variables === p.id}
                  onPress={() => onConfirm(p)}
                />
              </View>
            </View>
          </View>
        );
      })}
      {viewing ? (
        <ProofViewer
          path={viewing.screenshot_path}
          code={viewing.code}
          onClose={() => setViewing(null)}
        />
      ) : null}
      <Sheet ref={sheet} onDismiss={() => setRejecting(null)}>
        <ReasonSheetContent
          title={t('verify.rejectTitle')}
          body={
            rejecting
              ? t('verify.rejectBody', { name: rejecting.customerName, code: rejecting.code })
              : undefined
          }
          label={t('verify.rejectReason')}
          suggestions={[t('verify.reasonNotFound'), t('verify.reasonAmount')]}
          confirmLabel={t('verify.rejectConfirm')}
          danger
          maxLength={500}
          busy={reject.isPending}
          error={sheetError}
          onCancel={() => sheet.current?.dismiss()}
          onConfirm={(reason) => {
            if (!rejecting) return;
            if (!online) return setSheetError(errorMessage('NETWORK_OFFLINE'));
            reject.mutate(
              { id: rejecting.id, reason },
              {
                onSuccess: () => {
                  sheet.current?.dismiss();
                  toast(t('verify.rejected'));
                },
                onError: (err) => setSheetError(errorMessage(err)),
              },
            );
          }}
        />
      </Sheet>
    </View>
  );
}

export const toVerifyItem = (p: PaymentToVerify, timezone: string): VerifyItem => ({
  id: p.id,
  amount_paise: p.amount_paise,
  utr: p.utr,
  screenshot_path: p.screenshot_path,
  created_at: p.created_at,
  review_due_at: p.review_due_at,
  code: p.b.code,
  customerName: p.b.contact_name,
  timezone,
});

export const toRefundItem = (r: RefundToSend, timezone: string): RefundItem => ({
  id: r.id,
  amount_paise: r.amount_paise,
  customer_upi_id: r.customer_upi_id,
  due_by: r.due_by,
  code: r.b.code,
  customerName: r.b.contact_name,
  timezone,
});

/** One refund the manager owes. */
export type RefundItem = {
  id: string;
  amount_paise: number;
  customer_upi_id: string | null;
  due_by: string;
  code: string;
  customerName: string;
  timezone: string;
};

/** Refunds to send by UPI within 7 days; overdue ones are flagged (and shown to admins). */
export function RefundSendList({ items, now }: { items: RefundItem[]; now: number }) {
  const { t } = useTranslation();
  const online = useIsOnline();
  const mark = useMarkRefundSent();
  const sheet = useRef<BottomSheetModal>(null);
  const [sending, setSending] = useState<RefundItem | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);

  return (
    <View>
      {items.map((r) => {
        const overdue = Date.parse(r.due_by) <= now;
        return (
          <View key={r.id} className="mb-3 gap-2 rounded-card border border-line bg-surface p-4">
            <Text className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>
              {t('refunds.amount', { amount: formatINR(r.amount_paise), name: r.customerName })}
            </Text>
            <Text variant="caption" tone={overdue ? 'danger' : 'muted'}>
              {[
                r.code,
                overdue
                  ? t('refunds.overdue', { date: formatDate(r.due_by, r.timezone) })
                  : t('refunds.dueBy', { date: formatDate(r.due_by, r.timezone) }),
              ].join(' · ')}
            </Text>
            {r.customer_upi_id ? (
              <CopyRow label={t('pay.upiId')} value={r.customer_upi_id} />
            ) : (
              <Text variant="caption" tone="muted">
                {t('refunds.noUpi')}
              </Text>
            )}
            <Button
              label={t('refunds.markSent')}
              accessibilityLabel={t('refunds.markSentFor', { code: r.code })}
              onPress={() => {
                setSending(r);
                setSheetError(null);
                sheet.current?.present();
              }}
            />
          </View>
        );
      })}
      <Sheet ref={sheet} onDismiss={() => setSending(null)}>
        {sending ? (
          <RefundSentSheetContent
            amountPaise={sending.amount_paise}
            busy={mark.isPending}
            error={sheetError}
            onCancel={() => sheet.current?.dismiss()}
            onConfirm={(method, utr) => {
              if (!online) return setSheetError(errorMessage('NETWORK_OFFLINE'));
              mark.mutate(
                { id: sending.id, method, utr },
                {
                  onSuccess: () => {
                    sheet.current?.dismiss();
                    toast(t('refunds.sent'));
                  },
                  onError: (err) => setSheetError(errorMessage(err)),
                },
              );
            }}
          />
        ) : null}
      </Sheet>
    </View>
  );
}

/**
 * "Refund sent?": by UPI (the refund's UTR is required) or in cash at the hall (no UTR). Either
 * way the customer then confirms received / not received; the server enforces both rules.
 */
export function RefundSentSheetContent({
  amountPaise,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  amountPaise: number;
  busy: boolean;
  error: string | null;
  onConfirm: (method: RefundMethod, utr: string | null) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [method, setMethod] = useState<RefundMethod>('upi');
  const amount = formatINR(amountPaise);
  const choice = (
    <View className="gap-3">
      <View className="flex-row gap-2">
        <Chip
          label={t('refunds.methodUpi')}
          selected={method === 'upi'}
          onPress={() => setMethod('upi')}
        />
        <Chip
          label={t('refunds.methodCash')}
          selected={method === 'cash'}
          onPress={() => setMethod('cash')}
        />
      </View>
      <Text tone="muted">
        {method === 'upi' ? t('refunds.sentBody', { amount }) : t('refunds.cashBody', { amount })}
      </Text>
    </View>
  );
  if (method === 'upi') {
    return (
      <ReasonSheetContent
        title={t('refunds.sentTitle')}
        body={choice}
        label={t('refunds.utr')}
        placeholder="123456789012"
        confirmLabel={t('refunds.sentConfirm')}
        maxLength={16}
        busy={busy}
        error={error}
        onCancel={onCancel}
        onConfirm={(utr) => onConfirm('upi', utr)}
      />
    );
  }
  return (
    <View className="gap-4 pt-2">
      <Text variant="heading" accessibilityRole="header">
        {t('refunds.sentTitle')}
      </Text>
      {choice}
      {error ? (
        <Text variant="secondary" tone="danger" accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      <View className="gap-2">
        <Button
          label={t('refunds.cashConfirm')}
          loading={busy}
          onPress={() => onConfirm('cash', null)}
        />
        <Button variant="secondary" label={t('common.notNow')} onPress={onCancel} disabled={busy} />
      </View>
    </View>
  );
}
