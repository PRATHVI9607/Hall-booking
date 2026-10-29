import { zodResolver } from '@hookform/resolvers/zod';
import { formatINR, parseErrorCode, upiPayUrl } from '@mantapa/shared';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import CalendarPlus from 'lucide-react-native/icons/calendar-plus';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import CircleX from 'lucide-react-native/icons/circle-x';
import Clock from 'lucide-react-native/icons/clock';
import Hourglass from 'lucide-react-native/icons/hourglass';
import ImagePlus from 'lucide-react-native/icons/image-plus';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { KeyboardAvoidingView, Linking, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { BottomBar } from '@/components/ui/bottom-bar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FormInput } from '@/components/ui/form-input';
import { OfflineBanner } from '@/components/ui/offline-banner';
import { SectionHeader } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { HoldCountdown } from '@/features/booking/hold-countdown';
import { bookingKeys } from '@/features/bookings/api';
import { calendarLink } from '@/features/bookings/calendar';
import { useBooking } from '@/features/bookings/hooks';
import type { BookingDetail } from '@/features/bookings/types';
import { PushOffer } from '@/features/notifications/push-offer';
import { useHoldReminder } from '@/features/notifications/use-hold-reminder';
import { type PaymentDetails, submitProof, uploadProof } from '@/features/payments/api';
import { CopyRow } from '@/features/payments/copy-row';
import { QrPayInfo } from '@/features/payments/qr-pay-info';
import { paymentKeys, usePaymentDetails, useSignedUrl } from '@/features/payments/hooks';
import { type ProofInput, proofSchema } from '@/features/payments/schemas';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatTimeRange } from '@/lib/format';
import { useIsOnline } from '@/lib/network';
import { useBookingDraft } from '@/stores/booking-draft';
import { useColors } from '@/theme/hooks';

const DUE = new Set(['held', 'awaiting_payment']);
/** Realtime is the main signal while the hall checks; this poll is the fallback. */
const WAITING_POLL_MS = 30_000;

/**
 * Pay the advance by UPI straight to the hall manager, then send the UTR + screenshot (PRD §6).
 * Only the booking row's status (decided in SQL by the manager) ever says "confirmed".
 */
export default function PayScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const booking = useBooking(id, { watch: true });
  const b = booking.data;
  const due = !!b && DUE.has(b.status);
  const details = usePaymentDetails(id, due);
  const { refetch } = booking;

  useEffect(() => {
    if (b?.status !== 'payment_submitted') return;
    const timer = setInterval(() => void refetch(), WAITING_POLL_MS);
    return () => clearInterval(timer);
  }, [b?.status, refetch]);

  useHoldReminder(
    due && b?.expires_at
      ? { bookingId: id, expiresAt: b.expires_at, hallName: b.hall?.name ?? '' }
      : null,
  );

  const header = (
    <View style={{ paddingTop: insets.top }} className="px-gutter">
      <OfflineBanner />
      <TopBar title={t('pay.title')} subtitle={b?.code} />
    </View>
  );

  if (!b) {
    return (
      <View className="flex-1 bg-bg">
        {header}
        <View className="gap-4 px-gutter">
          {booking.isPending ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <EmptyState
              title={t('booking.notFound')}
              body={booking.error ? errorMessage(booking.error) : undefined}
              actionLabel={t('common.retry')}
              onAction={() => void booking.refetch()}
            />
          )}
        </View>
      </View>
    );
  }

  if (due) {
    return (
      <View className="flex-1 bg-bg">
        {header}
        {details.data ? (
          <PayForm b={b} d={details.data} />
        ) : details.isError ? (
          <View className="px-gutter">
            <EmptyState
              title={errorMessage(details.error)}
              actionLabel={t('common.retry')}
              onAction={() => void Promise.all([details.refetch(), booking.refetch()])}
            />
          </View>
        ) : (
          <View className="gap-4 px-gutter">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-64 w-full" />
          </View>
        )}
      </View>
    );
  }

  return (
    <View className="flex-1 bg-bg">
      {header}
      <ScrollView contentContainerClassName="flex-grow justify-center gap-5 px-gutter py-section">
        <Outcome b={b} />
      </ScrollView>
    </View>
  );
}

function PayForm({ b, d }: { b: BookingDetail; d: PaymentDetails }) {
  const { t } = useTranslation();
  const c = useColors();
  const qc = useQueryClient();
  const online = useIsOnline();
  const qr = useSignedUrl('payment-qr', d.qr_path);
  const [stage, setStage] = useState<'idle' | 'uploading' | 'submitting'>('idle');
  const { control, handleSubmit, setValue, setError } = useForm<ProofInput>({
    resolver: zodResolver(proofSchema),
    defaultValues: { utr: '', screenshot: null },
    mode: 'onTouched',
  });
  const shot = useWatch({ control, name: 'screenshot' });
  const price = formatINR(d.amount_paise);

  const openUpi = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    const url = upiPayUrl({
      upiId: d.upi_id,
      payeeName: d.payee_name,
      amountPaise: d.amount_paise,
      note: d.booking_code,
    });
    Linking.openURL(url).catch(() => toast.error(t('pay.noUpiApp')));
  };

  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      exif: false,
    });
    if (res.canceled || !res.assets[0]) return;
    const { uri, width, height } = res.assets[0];
    setValue('screenshot', { uri, width, height }, { shouldValidate: true });
  };

  const submit = handleSubmit(async (v) => {
    if (!online) return void toast.error(errorMessage('NETWORK_OFFLINE'));
    const parsed = proofSchema.parse(v);
    try {
      setStage('uploading');
      const path = await uploadProof(b.id, parsed.screenshot!);
      setStage('submitting');
      await submitProof(b.id, parsed.utr, path);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined,
      );
      toast(t('pay.submitted'));
    } catch (err) {
      const code = parseErrorCode(err);
      if (code === 'UTR_INVALID' || code === 'UTR_ALREADY_USED') {
        setError('utr', { message: errorMessage(err) });
      } else {
        toast.error(errorMessage(err));
      }
    } finally {
      setStage('idle');
      void qc.invalidateQueries({ queryKey: bookingKeys.detail(b.id) });
      void qc.invalidateQueries({ queryKey: bookingKeys.mine });
      void qc.invalidateQueries({ queryKey: paymentKeys.details(b.id) });
    }
  });

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-4 px-gutter pb-section"
      >
        <Card className="gap-2">
          <Text variant="caption" tone="muted">
            {t('pay.amountFor', { hall: d.hall_name })}
          </Text>
          <Text variant="display" style={{ fontVariant: ['tabular-nums'] }}>
            {price}
          </Text>
          <HoldCountdown
            expiresAt={d.expires_at}
            holdMinutes={0}
            onExpire={() => void qc.invalidateQueries({ queryKey: bookingKeys.detail(b.id) })}
          />
        </Card>

        <Button label={t('pay.payButton', { price })} onPress={openUpi} />
        <Text variant="caption" tone="muted">
          {t('pay.payHint', { price, payee: d.payee_name })}
        </Text>

        <Card>
          <CopyRow label={t('pay.upiId')} value={d.upi_id} />
          <View className="border-b border-line py-2">
            <Text variant="caption" tone="muted">
              {t('pay.payee')}
            </Text>
            <Text className="font-semibold">{d.payee_name}</Text>
          </View>
          {/* Amount + code sit under the QR; without a QR they go here instead. */}
          {d.qr_path ? null : <QrPayInfo d={d} />}
        </Card>

        {d.qr_path ? (
          <>
            <SectionHeader title={t('pay.qrTitle')} />
            <Card className="items-center gap-3">
              <Text variant="secondary" tone="muted" className="text-center">
                {t('pay.qrBody')}
              </Text>
              {qr.data ? (
                <Image
                  source={{ uri: qr.data }}
                  cachePolicy="memory"
                  contentFit="contain"
                  style={{ width: 240, height: 240 }}
                  accessibilityLabel={t('pay.qrA11y', { payee: d.payee_name })}
                />
              ) : qr.isError ? (
                <Text variant="secondary" tone="muted" className="text-center">
                  {t('pay.qrMissing')}
                </Text>
              ) : (
                <Skeleton className="h-60 w-60" />
              )}
              <QrPayInfo d={d} />
            </Card>
          </>
        ) : null}

        <SectionHeader title={t('pay.proofTitle')} />
        <Text variant="secondary" tone="muted">
          {t('pay.proofBody')}
        </Text>
        <FormInput
          control={control}
          name="utr"
          label={t('pay.utr')}
          placeholder="123456789012"
          keyboardType="number-pad"
          maxLength={16}
          autoComplete="off"
        />
        <Text variant="caption" tone="muted">
          {t('pay.utrHint')}
        </Text>
        <Controller
          control={control}
          name="screenshot"
          render={({ fieldState }) => (
            <View className="gap-2">
              <Text variant="secondary" className="font-semibold">
                {t('pay.screenshot')}
              </Text>
              <Text variant="caption" tone="muted">
                {t('pay.privacyHint')}
              </Text>
              {shot ? (
                <Image
                  source={{ uri: shot.uri }}
                  contentFit="contain"
                  style={{ width: '100%', height: 220, borderRadius: 12 }}
                  accessibilityLabel={t('pay.screenshotA11y')}
                />
              ) : null}
              <Button
                variant="secondary"
                label={t(shot ? 'pay.changeScreenshot' : 'pay.addScreenshot')}
                icon={<ImagePlus color={c.ink} size={18} />}
                onPress={() => void pick()}
              />
              {fieldState.error?.message ? (
                <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
                  {fieldState.error.message}
                </Text>
              ) : null}
            </View>
          )}
        />
      </ScrollView>
      <BottomBar>
        <Button
          label={stage === 'uploading' ? t('pay.submitting') : t('pay.submit')}
          loading={stage !== 'idle'}
          disabled={!online}
          onPress={() => void submit()}
        />
      </BottomBar>
    </KeyboardAvoidingView>
  );
}

/** After paying: waiting for the hall, confirmed, rejected, or the window ran out. */
function Outcome({ b }: { b: BookingDetail }) {
  const { t } = useTranslation();
  const c = useColors();
  const tz = b.hall?.timezone ?? 'Asia/Kolkata';
  const viewBooking = () => router.replace({ pathname: '/booking/[id]', params: { id: b.id } });
  const pickAnother = () => {
    useBookingDraft.getState().clearSlot();
    router.replace({ pathname: '/hall/[id]/book/slot', params: { id: b.hall_id } });
  };
  const submitted = b.payments.find((p) => p.status === 'submitted');
  const rejected = b.payments.find((p) => p.status === 'rejected');

  if (b.status === 'payment_submitted') {
    return (
      <View className="items-center gap-4" accessibilityLiveRegion="polite">
        <Hourglass color={c.info} size={56} />
        <Text variant="title" accessibilityRole="header" className="text-center">
          {t('pay.waitingTitle')}
        </Text>
        <Text tone="muted" className="text-center">
          {t('pay.waitingBody', {
            hall: b.hall?.name ?? '',
            utr: submitted?.utr ?? '',
            hours: b.hall?.payment_review_hours ?? 24,
          })}
        </Text>
        <PushOffer />
        <Button variant="secondary" label={t('result.viewBooking')} onPress={viewBooking} />
      </View>
    );
  }

  if (b.status === 'confirmed' || b.status === 'completed') {
    return (
      <View className="gap-4">
        <View className="items-center gap-3" accessibilityLiveRegion="polite">
          <CircleCheck color={c.accent} size={56} />
          <Text variant="title" accessibilityRole="header" className="text-center">
            {t('result.confirmedTitle')}
          </Text>
        </View>
        <Card className="gap-1">
          <Text variant="caption" tone="muted">
            {t('result.bookingId')}
          </Text>
          <Text variant="heading" selectable style={{ fontVariant: ['tabular-nums'] }}>
            {b.code}
          </Text>
          <Text className="mt-2 font-semibold">{b.hall?.name}</Text>
          <Text variant="secondary" tone="muted">
            {`${formatDate(b.starts_at, tz)} · ${formatTimeRange(b.starts_at, b.ends_at, tz)}`}
          </Text>
        </Card>
        <Button
          variant="secondary"
          icon={<CalendarPlus color={c.ink} size={18} />}
          label={t('result.addToCalendar')}
          onPress={() =>
            void Linking.openURL(
              calendarLink({
                title: t('result.calendarTitle', { type: b.event_type, hall: b.hall?.name ?? '' }),
                startsAt: b.starts_at,
                endsAt: b.ends_at,
                location: [b.hall?.name, b.hall?.address, b.hall?.city].filter(Boolean).join(', '),
                details: t('result.calendarDetails', { code: b.code }),
              }),
            )
          }
        />
        <Button label={t('result.viewBooking')} onPress={viewBooking} />
      </View>
    );
  }

  if (b.status === 'rejected' && rejected) {
    return (
      <View className="items-center gap-4" accessibilityLiveRegion="polite">
        <CircleX color={c.danger} size={56} />
        <Text variant="title" accessibilityRole="header" className="text-center">
          {t('pay.rejectedTitle')}
        </Text>
        <Text tone="muted" className="text-center">
          {t('pay.rejectedBody', { reason: rejected.reject_reason ?? '' })}
        </Text>
        <Button label={t('result.viewBooking')} onPress={viewBooking} />
        <Button variant="ghost" label={t('result.pickAnother')} onPress={pickAnother} />
      </View>
    );
  }

  return (
    <View className="items-center gap-4" accessibilityLiveRegion="polite">
      <Clock color={c['ink-muted']} size={56} />
      <Text variant="title" accessibilityRole="header" className="text-center">
        {t('result.expiredTitle')}
      </Text>
      <Text tone="muted" className="text-center">
        {t('result.expiredBody')}
      </Text>
      <Button label={t('result.pickAnother')} onPress={pickAnother} />
      <Button variant="ghost" label={t('result.viewBooking')} onPress={viewBooking} />
    </View>
  );
}
