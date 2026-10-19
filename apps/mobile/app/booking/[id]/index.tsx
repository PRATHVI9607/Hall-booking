import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { parseErrorCode } from '@mantapa/shared';
import { useQueryClient } from '@tanstack/react-query';
import * as Print from 'expo-print';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import CalendarPlus from 'lucide-react-native/icons/calendar-plus';
import Info from 'lucide-react-native/icons/info';
import { useRef, useState } from 'react';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { CancellationTiers } from '@/components/domain/cancellation-tiers';
import { PriceBreakdown } from '@/components/domain/price-breakdown';
import { StatusTimeline } from '@/components/domain/status-timeline';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { OfflineBanner } from '@/components/ui/offline-banner';
import { SectionHeader } from '@/components/ui/section-header';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { HoldCountdown } from '@/features/booking/hold-countdown';
import { bookingKeys } from '@/features/bookings/api';
import { calendarLink } from '@/features/bookings/calendar';
import { CancelSheetContent } from '@/features/bookings/cancel-sheet';
import { useBooking, useCancelBooking, useCancellationQuote } from '@/features/bookings/hooks';
import { PaymentSection } from '@/features/bookings/payment-section';
import { receiptHtml } from '@/features/bookings/receipt';
import { PushOffer } from '@/features/notifications/push-offer';
import { useHoldReminder } from '@/features/notifications/use-hold-reminder';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatINR, formatTimeRange } from '@/lib/format';
import { useIsOnline } from '@/lib/network';
import { useNow } from '@/lib/use-now';
import { useColors } from '@/theme/hooks';

const REVIEW_EDIT_MS = 7 * 24 * 60 * 60 * 1000;

export default function BookingDetailScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const online = useIsOnline();
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const booking = useBooking(id, { watch: true });
  const b = booking.data;
  const sheet = useRef<BottomSheetModal>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [refundUpi, setRefundUpi] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const cancelQuote = useCancellationQuote(id, cancelOpen);
  const cancel = useCancelBooking(id);
  const now = useNow(15_000);

  const live =
    !!b &&
    ['held', 'awaiting_payment'].includes(b.status) &&
    !!b.expires_at &&
    Date.parse(b.expires_at) > now;
  useHoldReminder(
    live && b?.expires_at
      ? { bookingId: id, expiresAt: b.expires_at, hallName: b.hall?.name ?? '' }
      : null,
  );

  if (booking.isPending) {
    return (
      <View className="flex-1 gap-4 bg-bg px-gutter" style={{ paddingTop: insets.top }}>
        <TopBar />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-40 w-full" />
      </View>
    );
  }
  if (!b) {
    return (
      <View className="flex-1 bg-bg px-gutter" style={{ paddingTop: insets.top }}>
        <TopBar />
        <EmptyState
          title={t('booking.notFound')}
          body={booking.error ? errorMessage(booking.error) : undefined}
          actionLabel={t('common.retry')}
          onAction={() => void booking.refetch()}
        />
      </View>
    );
  }

  const tz = b.hall?.timezone ?? 'Asia/Kolkata';
  const cancellable =
    ['held', 'pending_approval', 'awaiting_payment'].includes(b.status) ||
    (b.status === 'confirmed' && Date.parse(b.starts_at) > now);
  const hasReceipt = b.payments.some((p) => p.status === 'confirmed');
  const canReview = b.status === 'completed' && !b.review;
  const canEditReview = !!b.review && now - Date.parse(b.review.created_at) < REVIEW_EDIT_MS;

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: bookingKeys.detail(id) }),
      qc.invalidateQueries({ queryKey: bookingKeys.mine }),
    ]);

  const toPay = () => router.push({ pathname: '/booking/[id]/pay', params: { id: b.id } });

  const shareReceipt = async () => {
    setSharing(true);
    try {
      const { uri } = await Print.printToFileAsync({ html: receiptHtml(b) });
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: t('booking.receipt'),
      });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSharing(false);
    }
  };

  const openCancel = () => {
    setReason('');
    setRefundUpi('');
    setCancelError(null);
    setCancelOpen(true);
    void cancelQuote.refetch();
    sheet.current?.present();
  };
  const confirmCancel = () => {
    if (!online) return setCancelError(t('booking.offline'));
    setCancelError(null);
    cancel.mutate(
      { reason, upiId: cancelQuote.data?.needs_upi ? refundUpi : null },
      {
        onSuccess: () => {
          sheet.current?.dismiss();
          toast(t('cancel.done'));
        },
        onError: (err) =>
          setCancelError(
            parseErrorCode(err) === 'INVALID_STATUS'
              ? t('cancel.notCancellable')
              : errorMessage(err),
          ),
      },
    );
  };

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
        <Card className="gap-2">
          <Badge kind="booking" status={b.status} />
          <Text variant="heading">{b.hall?.name ?? t('bookings.hallUnavailable')}</Text>
          <Text>{formatDate(b.starts_at, tz)}</Text>
          <Text variant="secondary" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
            {formatTimeRange(b.starts_at, b.ends_at, tz)}
          </Text>
          <Text variant="secondary" tone="muted">
            {t('booking.eventSummary', { type: b.event_type, count: b.guest_count })}
          </Text>
          <Text variant="caption" tone="muted" selectable>
            {t('booking.idLine', { code: b.code })}
          </Text>
        </Card>

        {b.status === 'pending_approval' ? (
          <View className="flex-row gap-2 rounded-input bg-info/10 p-3" accessible>
            <Info color={c.info} size={18} />
            <Text variant="secondary" className="flex-1">
              {t('booking.awaitingApproval', { hours: b.hall?.approval_response_hours ?? 24 })}
            </Text>
          </View>
        ) : null}
        {from === 'request' ? <PushOffer /> : null}
        {b.cancel_reason && (b.status === 'cancelled' || b.status === 'rejected') ? (
          <Text variant="secondary" tone="muted">
            {t('booking.reason', { reason: b.cancel_reason })}
          </Text>
        ) : null}

        {live ? (
          <View className="gap-3">
            <HoldCountdown
              expiresAt={b.expires_at}
              holdMinutes={30}
              onExpire={() => void refresh()}
            />
            <Button
              label={t('booking.payAdvance', { price: formatINR(b.advance_paise) })}
              onPress={toPay}
            />
          </View>
        ) : null}
        {b.status === 'payment_submitted' ? (
          <View className="gap-2 rounded-input bg-info/10 p-3" accessible>
            <Text variant="secondary">{t('booking.submittedInfo')}</Text>
            <Button variant="ghost" label={t('booking.viewPayment')} onPress={toPay} />
          </View>
        ) : null}
        {b.status === 'confirmed' ? (
          <Button
            variant="secondary"
            icon={<CalendarPlus color={c.ink} size={18} />}
            label={t('booking.addToCalendar')}
            onPress={() =>
              void Linking.openURL(
                calendarLink({
                  title: t('result.calendarTitle', {
                    type: b.event_type,
                    hall: b.hall?.name ?? '',
                  }),
                  startsAt: b.starts_at,
                  endsAt: b.ends_at,
                  location: [b.hall?.name, b.hall?.address, b.hall?.city]
                    .filter(Boolean)
                    .join(', '),
                  details: t('result.calendarDetails', { code: b.code }),
                }),
              )
            }
          />
        ) : null}
        {canReview ? (
          <Button
            label={t('booking.rate')}
            onPress={() => router.push({ pathname: '/booking/[id]/review', params: { id } })}
          />
        ) : null}

        <SectionHeader title={t('booking.paymentTitle')} />
        <Card>
          <PriceBreakdown quote={b.price_snapshot} timezone={tz} context="booking" />
          {b.balance_paid ? (
            <Text variant="caption" tone="accent" className="pt-1 font-semibold">
              {t('booking.balanceSettled')}
            </Text>
          ) : null}
        </Card>
        <PaymentSection b={b} tz={tz} />
        {hasReceipt ? (
          <Button
            variant="secondary"
            label={t('booking.shareReceipt')}
            loading={sharing}
            onPress={() => void shareReceipt()}
          />
        ) : null}

        {b.booking_events.length > 0 ? (
          <>
            <SectionHeader title={t('booking.timelineTitle')} />
            <StatusTimeline events={b.booking_events} timezone={tz} />
          </>
        ) : null}

        <SectionHeader title={t('hall.section.cancellation')} />
        <CancellationTiers tiers={b.policy_snapshot} />

        {b.review ? (
          <>
            <SectionHeader title={t('booking.yourReview')} />
            <Text>{t('rating.outOfFive', { value: b.review.rating })}</Text>
            {b.review.comment ? <Text variant="secondary">{b.review.comment}</Text> : null}
            {canEditReview ? (
              <Button
                variant="secondary"
                label={t('booking.editReview')}
                onPress={() => router.push({ pathname: '/booking/[id]/review', params: { id } })}
              />
            ) : null}
          </>
        ) : null}

        <Button
          variant="ghost"
          label={t('booking.viewHall')}
          onPress={() => router.push(`/hall/${b.hall_id}`)}
        />
        {cancellable ? (
          <Button variant="ghost" label={t('booking.cancel')} onPress={openCancel} />
        ) : null}
      </ScrollView>
      <Sheet ref={sheet} onDismiss={() => setCancelOpen(false)}>
        <CancelSheetContent
          quote={cancelQuote.data}
          quoteError={cancelQuote.error ? errorMessage(cancelQuote.error) : null}
          reason={reason}
          onReason={setReason}
          refundUpi={refundUpi}
          onRefundUpi={setRefundUpi}
          onConfirm={confirmCancel}
          onKeep={() => sheet.current?.dismiss()}
          busy={cancel.isPending}
          error={cancelError}
        />
      </Sheet>
    </View>
  );
}
