import { eventDetailsSchema, formatDay, parseErrorCode, todayIn } from '@mantapa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { CancellationTiers } from '@/components/domain/cancellation-tiers';
import { PriceBreakdown } from '@/components/domain/price-breakdown';
import { BottomBar } from '@/components/ui/bottom-bar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { FormError } from '@/features/auth/auth-header';
import { createBooking, getQuote, quoteKey } from '@/features/booking/api';
import { HoldCountdown } from '@/features/booking/hold-countdown';
import { bookingKeys } from '@/features/bookings/api';
import { useHall } from '@/features/halls/hooks';
import type { CancellationTier } from '@/features/halls/types';
import { errorMessage } from '@/lib/errors';
import { formatINR, formatTimeRange } from '@/lib/format';
import { useIsOnline } from '@/lib/network';
import { useBookingDraft } from '@/stores/booking-draft';

/** Step 3 of 3: itemised server quote, policy, then pay or send request (PRD §4.2, §6.2). */
export default function ReviewAndPay() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const online = useIsOnline();
  const { id } = useLocalSearchParams<{ id: string }>();
  const hallQuery = useHall(id);
  const hall = hallQuery.data?.hall;
  const draft = useBookingDraft();
  const event = eventDetailsSchema.safeParse(draft.event);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quote = useQuery({
    queryKey:
      draft.slot && event.success
        ? quoteKey(id, draft.slot, event.data.guest_count)
        : ['quote', 'none'],
    queryFn: () => getQuote(id, draft.slot!, event.data!.guest_count),
    enabled: !!draft.slot && event.success,
    staleTime: 30_000,
  });

  if (!draft.slot || !event.success) {
    return (
      <Screen>
        <TopBar />
        <EmptyState
          title={t('booking.noSlotTitle')}
          actionLabel={t('booking.pickSlot')}
          onAction={() => router.replace({ pathname: '/hall/[id]/book/slot', params: { id } })}
        />
      </Screen>
    );
  }

  const slot = draft.slot;
  const tz = hall?.timezone ?? 'Asia/Kolkata';
  const q = quote.data;
  // Zero-advance quotes always go through the manager (nothing to pay to hold the slot);
  // the server marks them requires_approval and create_booking makes a request.
  const approval = !!hall?.requires_approval || !!q?.requires_approval || q?.advance === 0;

  const toPay = (bookingId: string) => {
    draft.reset();
    router.dismissAll();
    router.push({ pathname: '/booking/[id]/pay', params: { id: bookingId } });
  };

  const onSlotTaken = () => {
    toast.error(errorMessage('SLOT_TAKEN'));
    draft.clearSlot();
    void qc.invalidateQueries({ queryKey: ['availability', id] });
    router.dismissTo({ pathname: '/hall/[id]/book/slot', params: { id } });
  };

  const submit = async () => {
    if (!accepted) {
      setError(t('booking.acceptPolicy'));
      return;
    }
    if (!online) {
      setError(t('booking.offline'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Same key on every retry: the server hands back the booking it already made.
      const booking = await createBooking(id, slot, event.data, draft.idempotencyKey!);
      draft.setBookingId(booking.id);
      void qc.invalidateQueries({ queryKey: bookingKeys.mine });

      if (booking.status === 'pending_approval') {
        toast(t('booking.requestSent'));
        draft.reset();
        router.dismissAll();
        router.push({ pathname: '/booking/[id]', params: { id: booking.id, from: 'request' } });
        return;
      }
      // Held (or a retried, already-paid booking): the pay screen shows the right state.
      toPay(booking.id);
    } catch (err) {
      const code = parseErrorCode(err);
      if (code === 'SLOT_TAKEN') onSlotTaken();
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const label = approval
    ? t('booking.sendRequest')
    : q
      ? t('booking.payAdvance', { price: formatINR(q.advance) })
      : t('booking.toPay');

  return (
    <View className="flex-1 bg-bg">
      <Screen scroll className="gap-4 pb-section">
        <TopBar title={t('booking.reviewTitle')} subtitle={t('booking.step', { n: 3 })} />
        <Card className="gap-1">
          <Text className="font-semibold">{hall?.name}</Text>
          <Text variant="secondary">{formatDay(todayIn(tz, slot.startsAt), true)}</Text>
          <Text variant="secondary" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
            {formatTimeRange(slot.startsAt, slot.endsAt, tz)}
          </Text>
          <Text variant="secondary" tone="muted">
            {t('booking.eventSummary', {
              type: event.data.event_type,
              count: event.data.guest_count,
            })}
          </Text>
        </Card>

        <SectionHeader title={t('booking.priceTitle')} />
        {quote.isPending ? (
          <View className="gap-2">
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-2/3" />
          </View>
        ) : quote.isError ? (
          <View className="gap-2">
            <Text tone="danger">{errorMessage(quote.error)}</Text>
            <Button
              variant="secondary"
              label={t('common.retry')}
              onPress={() => void quote.refetch()}
            />
          </View>
        ) : q ? (
          <Card>
            <PriceBreakdown quote={q} timezone={tz} />
          </Card>
        ) : null}

        <SectionHeader title={t('hall.section.cancellation')} />
        {hall ? <CancellationTiers tiers={hall.cancellation_tiers as CancellationTier[]} /> : null}
        <Checkbox checked={accepted} onChange={setAccepted} label={t('booking.policyCheckbox')} />

        {approval ? (
          <Text variant="secondary" tone="muted">
            {t('booking.approvalCopy', { hours: hall?.approval_response_hours ?? 24 })}
          </Text>
        ) : (
          <HoldCountdown expiresAt={null} holdMinutes={hall?.hold_minutes ?? 30} />
        )}
        <FormError message={error} />
      </Screen>
      <BottomBar>
        <Button
          label={label}
          onPress={() => void submit()}
          loading={busy}
          disabled={!q || !hall || !online}
        />
        {!online ? (
          <Text variant="caption" tone="muted" className="pt-2 text-center">
            {t('booking.offline')}
          </Text>
        ) : null}
      </BottomBar>
    </View>
  );
}
