import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { OfflineBanner } from '@/components/ui/offline-banner';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { formatINR } from '@/lib/format';
import { advanceReceived, ManagerBookingView } from '@/features/manage/booking-detail';
import {
  useApproveBooking,
  useManagerBooking,
  useManagerCancel,
  useMarkBalanceReceived,
  useMarkBookingIssue,
  useRejectBooking,
} from '@/features/manage/hooks';
import { PaymentVerifyList, RefundSendList } from '@/features/manage/payment-verify';
import { ReasonSheetContent } from '@/features/manage/reason-sheet';
import { errorMessage } from '@/lib/errors';
import { useIsOnline } from '@/lib/network';
import { useNow } from '@/lib/use-now';
import { useColors } from '@/theme/hooks';

type SheetKind = 'decline' | 'cancel' | 'issue';

/** No-show / issue note (mark_booking_issue, audited). */
function IssueSheetContent({
  busy,
  error,
  onSave,
  onCancel,
}: {
  busy: boolean;
  error: string | null;
  onSave: (kind: 'no_show' | 'issue', note: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<'no_show' | 'issue'>('no_show');
  const [note, setNote] = useState('');
  return (
    <View className="gap-4 pt-2">
      <Text variant="heading" accessibilityRole="header">
        {t('mbooking.issueTitle')}
      </Text>
      <View className="flex-row gap-2">
        <Chip
          label={t('mbooking.noShow')}
          selected={kind === 'no_show'}
          onPress={() => setKind('no_show')}
        />
        <Chip
          label={t('mbooking.issueKind')}
          selected={kind === 'issue'}
          onPress={() => setKind('issue')}
        />
      </View>
      <Input
        label={t('mbooking.issueNote')}
        value={note}
        onChangeText={setNote}
        placeholder={t('mbooking.issueNotePlaceholder')}
        maxLength={500}
        multiline
      />
      {error ? (
        <Text variant="secondary" tone="danger" accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      <View className="gap-2">
        <Button label={t('mbooking.issueSave')} loading={busy} onPress={() => onSave(kind, note)} />
        <Button variant="secondary" label={t('common.notNow')} onPress={onCancel} disabled={busy} />
      </View>
    </View>
  );
}

/**
 * Manager view of one booking (PRD §4.3): customer, event, payment state; accept/decline,
 * verify the UPI payment, send a refund, mark balance received, cancel with reason (full
 * refund), mark a no-show or issue.
 */
export default function ManagerBookingScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const online = useIsOnline();
  const now = useNow(60_000);
  const { id } = useLocalSearchParams<{ id: string }>();
  const booking = useManagerBooking(id);
  const approve = useApproveBooking();
  const reject = useRejectBooking();
  const cancel = useManagerCancel();
  const markBalance = useMarkBalanceReceived();
  const markIssue = useMarkBookingIssue();
  const sheet = useRef<BottomSheetModal>(null);
  const [kind, setKind] = useState<SheetKind>('decline');
  const [sheetError, setSheetError] = useState<string | null>(null);
  const b = booking.data;

  if (!b) {
    return (
      <View className="flex-1 gap-4 bg-bg px-gutter" style={{ paddingTop: insets.top }}>
        <TopBar />
        {booking.isPending ? (
          <>
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-40 w-full" />
          </>
        ) : (
          <EmptyState
            title={t('booking.notFound')}
            body={booking.error ? errorMessage(booking.error) : undefined}
            actionLabel={t('common.retry')}
            onAction={() => void booking.refetch()}
          />
        )}
      </View>
    );
  }

  const offline = () => {
    if (online) return false;
    toast.error(errorMessage('NETWORK_OFFLINE'));
    return true;
  };
  const open = (k: SheetKind) => {
    setKind(k);
    setSheetError(null);
    sheet.current?.present();
  };
  const pending = b.status === 'pending_approval';
  const canMarkBalance =
    (b.status === 'confirmed' || b.status === 'completed') &&
    !b.balance_paid &&
    b.balance_paise > 0;
  const canCancel =
    (b.status === 'confirmed' || b.status === 'awaiting_payment') && Date.parse(b.starts_at) > now;
  const paid = advanceReceived(b);
  const submitted = b.payments.find((p) => p.status === 'submitted');
  const refundDue = b.refunds.find((r) => r.status === 'due');
  const canMarkIssue =
    (b.status === 'confirmed' || b.status === 'completed') && Date.parse(b.starts_at) <= now;

  const confirmBalance = () =>
    Alert.alert(
      t('mbooking.balanceTitle'),
      t('mbooking.balanceBody', { amount: formatINR(b.balance_paise), name: b.contact_name }),
      [
        { text: t('common.notNow'), style: 'cancel' },
        {
          text: t('mbooking.markBalance'),
          onPress: () => {
            if (offline()) return;
            markBalance.mutate(b.id, {
              onSuccess: () => toast(t('mbooking.balanceMarked')),
              onError: (err) => toast.error(errorMessage(err)),
            });
          },
        },
      ],
    );

  return (
    <View className="flex-1 bg-bg">
      <View style={{ paddingTop: insets.top }} className="px-gutter">
        <OfflineBanner />
        <TopBar title={t('booking.title')} subtitle={b.code} />
      </View>
      <ScrollView
        contentContainerClassName="gap-4 px-gutter pb-section"
        refreshControl={
          <RefreshControl
            refreshing={booking.isRefetching}
            onRefresh={() => void booking.refetch()}
            colors={[c.accent]}
          />
        }
      >
        <ManagerBookingView b={b} />

        {submitted && submitted.utr && submitted.review_due_at ? (
          <PaymentVerifyList
            now={now}
            items={[
              {
                id: submitted.id,
                amount_paise: submitted.amount_paise,
                utr: submitted.utr,
                screenshot_path: submitted.screenshot_path,
                created_at: submitted.created_at,
                review_due_at: submitted.review_due_at,
                code: b.code,
                customerName: b.contact_name,
                timezone: b.timezone,
              },
            ]}
          />
        ) : null}
        {refundDue ? (
          <RefundSendList
            now={now}
            items={[
              {
                id: refundDue.id,
                amount_paise: refundDue.amount_paise,
                customer_upi_id: refundDue.customer_upi_id,
                due_by: refundDue.due_by,
                code: b.code,
                customerName: b.contact_name,
                timezone: b.timezone,
              },
            ]}
          />
        ) : null}

        {pending ? (
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button
                variant="secondary"
                label={t('requests.decline')}
                onPress={() => open('decline')}
              />
            </View>
            <View className="flex-1">
              <Button
                label={t('requests.accept')}
                loading={approve.isPending}
                onPress={() => {
                  if (offline()) return;
                  approve.mutate(b.id, {
                    onSuccess: () => toast(t('requests.accepted', { name: b.contact_name })),
                    onError: (err) => toast.error(errorMessage(err)),
                  });
                }}
              />
            </View>
          </View>
        ) : null}
        {canMarkBalance ? (
          <Button
            label={t('mbooking.markBalanceAmount', { amount: formatINR(b.balance_paise) })}
            loading={markBalance.isPending}
            onPress={confirmBalance}
          />
        ) : null}
        {canMarkIssue ? (
          <Button variant="secondary" label={t('mbooking.issue')} onPress={() => open('issue')} />
        ) : null}
        {canCancel ? (
          <Button variant="ghost" label={t('mbooking.cancel')} onPress={() => open('cancel')} />
        ) : null}
        <Text variant="caption" tone="muted" className="text-center">
          {t('mbooking.audited')}
        </Text>
      </ScrollView>
      <Sheet ref={sheet}>
        {kind === 'decline' ? (
          <ReasonSheetContent
            title={t('requests.declineTitle')}
            body={t('requests.declineBody', { name: b.contact_name, code: b.code })}
            label={t('requests.reason')}
            suggestions={[
              t('requests.reasonBooked'),
              t('requests.reasonType'),
              t('requests.reasonGuests'),
            ]}
            confirmLabel={t('requests.declineConfirm')}
            danger
            maxLength={500}
            busy={reject.isPending}
            error={sheetError}
            onCancel={() => sheet.current?.dismiss()}
            onConfirm={(reason) => {
              if (!online) return setSheetError(errorMessage('NETWORK_OFFLINE'));
              reject.mutate(
                { id: b.id, reason },
                {
                  onSuccess: () => {
                    sheet.current?.dismiss();
                    toast(t('requests.declined'));
                  },
                  onError: (err) => setSheetError(errorMessage(err)),
                },
              );
            }}
          />
        ) : kind === 'issue' ? (
          <IssueSheetContent
            busy={markIssue.isPending}
            error={sheetError}
            onCancel={() => sheet.current?.dismiss()}
            onSave={(issueKind, note) => {
              if (!online) return setSheetError(errorMessage('NETWORK_OFFLINE'));
              markIssue.mutate(
                { id: b.id, kind: issueKind, note },
                {
                  onSuccess: () => {
                    sheet.current?.dismiss();
                    toast(t('mbooking.issueSaved'));
                  },
                  onError: (err) => setSheetError(errorMessage(err)),
                },
              );
            }}
          />
        ) : (
          <ReasonSheetContent
            title={t('mbooking.cancelTitle')}
            body={
              paid > 0
                ? t('mbooking.cancelRefund', { amount: formatINR(paid) })
                : t('mbooking.cancelNothingPaid')
            }
            label={t('mbooking.cancelReason')}
            placeholder={t('mbooking.cancelReasonPlaceholder')}
            confirmLabel={t('mbooking.cancelConfirm')}
            danger
            maxLength={500}
            busy={cancel.isPending}
            error={sheetError}
            onCancel={() => sheet.current?.dismiss()}
            onConfirm={(reason) => {
              if (!online) return setSheetError(errorMessage('NETWORK_OFFLINE'));
              cancel.mutate(
                { id: b.id, reason },
                {
                  onSuccess: () => {
                    sheet.current?.dismiss();
                    toast(t('mbooking.cancelled'));
                  },
                  onError: (err) => setSheetError(errorMessage(err)),
                },
              );
            }}
          />
        )}
      </Sheet>
    </View>
  );
}
