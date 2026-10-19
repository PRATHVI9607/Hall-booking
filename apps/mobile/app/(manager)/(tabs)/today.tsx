import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { addLocalDays, formatDay, localInstant, todayIn } from '@mantapa/shared';
import { router } from 'expo-router';
import ArrowLeftRight from 'lucide-react-native/icons/arrow-left-right';
import CalendarOff from 'lucide-react-native/icons/calendar-off';
import ClipboardList from 'lucide-react-native/icons/clipboard-list';
import Plus from 'lucide-react-native/icons/plus';
import UserPlus from 'lucide-react-native/icons/user-plus';
import Wallet from 'lucide-react-native/icons/wallet';
import { useMemo, useRef } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { BlockSheetContent } from '@/features/manage/block-sheet';
import { ManagerBookingRow } from '@/features/manage/booking-row';
import {
  useAdvanceReceived,
  useBalancesDue,
  useManagerBookings,
  useMyHallIds,
  usePendingRequests,
  useRefetchOnFocus,
} from '@/features/manage/hooks';
import { NoHalls } from '@/features/manage/no-halls';
import {
  PaymentVerifyList,
  RefundSendList,
  toRefundItem,
  toVerifyItem,
} from '@/features/manage/payment-verify';
import type { ManagerBooking } from '@/features/manage/types';
import { usePaymentsToVerify, useRefundsToSend } from '@/features/payments/hooks';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatINR } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { useModeStore } from '@/stores/mode';
import { useColors } from '@/theme/hooks';

function Stat({
  icon,
  label,
  value,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | null;
  onPress?: () => void;
}) {
  return (
    <PressableScale
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${label}: ${value ?? ''}`}
      disabled={!onPress}
      onPress={onPress}
      className="flex-1 gap-2 rounded-card border border-line bg-surface p-4"
    >
      {icon}
      {value === null ? (
        <Skeleton className="h-7 w-16" />
      ) : (
        <Text variant="title" style={{ fontVariant: ['tabular-nums'] }}>
          {value}
        </Text>
      )}
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </PressableScale>
  );
}

/** Manager home (PRD §4.3): today and the next 7 days, requests, money, balances due. */
export default function Today() {
  const { t } = useTranslation();
  const c = useColors();
  const setMode = useModeStore((s) => s.setMode);
  const blockSheet = useRef<BottomSheetModal>(null);
  const { halls, ids } = useMyHallIds();
  const tz = halls.data?.[0]?.timezone ?? 'Asia/Kolkata';
  const today = todayIn(tz);
  const range = useMemo(
    () => ({
      from: localInstant(today, '00:00', tz),
      to: localInstant(addLocalDays(today, 8), '00:00', tz),
      month: localInstant(`${today.slice(0, 7)}-01`, '00:00', tz),
    }),
    [today, tz],
  );
  const bookings = useManagerBookings(ids, range.from, range.to);
  const requests = usePendingRequests(ids);
  const balances = useBalancesDue(ids);
  const advance = useAdvanceReceived(ids, range.month);
  const payments = usePaymentsToVerify(ids);
  const refunds = useRefundsToSend(ids);
  const many = ids.length > 1;
  const now = useNow(60_000);
  const tzByHall = useMemo(
    () => new Map((halls.data ?? []).map((h) => [h.id, h.timezone])),
    [halls.data],
  );
  const tzOf = (hallId: string) => tzByHall.get(hallId) ?? tz;

  const refetchAll = () =>
    Promise.all([
      halls.refetch(),
      bookings.refetch(),
      requests.refetch(),
      balances.refetch(),
      advance.refetch(),
      payments.refetch(),
      refunds.refetch(),
    ]);
  useRefetchOnFocus(refetchAll);

  const days = useMemo(() => {
    const out = new Map<string, ManagerBooking[]>();
    for (const b of bookings.data ?? []) {
      // Skip lapsed holds/requests the expiry job has not swept yet.
      if (b.expires_at && Date.parse(b.expires_at) < now && b.status !== 'confirmed') continue;
      const day = todayIn(tzByHall.get(b.hall_id) ?? tz, b.starts_at);
      out.set(day, [...(out.get(day) ?? []), b]);
    }
    return out;
  }, [bookings.data, tzByHall, tz, now]);

  const toCustomer = () => {
    setMode('customer');
    router.replace('/explore');
  };

  const header = (
    <View className="flex-row items-center justify-between pb-3 pt-2">
      <View>
        <Text variant="title" accessibilityRole="header">
          {t('tabs.today')}
        </Text>
        <Text variant="secondary" tone="muted">
          {formatDay(today, true)}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('mode.toCustomer')}
        onPress={toCustomer}
        className="h-12 w-12 items-center justify-center"
      >
        <ArrowLeftRight color={c.ink} size={22} />
      </Pressable>
    </View>
  );

  if (halls.isPending) {
    return (
      <Screen>
        {header}
        <View className="gap-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </View>
      </Screen>
    );
  }
  if (!ids.length) {
    return (
      <Screen>
        {header}
        <NoHalls error={halls.error} onRetry={() => void halls.refetch()} />
      </Screen>
    );
  }

  const upcoming = [...Array(8).keys()].map((i) => addLocalDays(today, i));
  const todays = days.get(today) ?? [];
  const later = upcoming.slice(1).filter((d) => days.has(d));

  return (
    <Screen>
      <ScrollView
        className="-mx-gutter"
        contentContainerClassName="px-gutter pb-section"
        refreshControl={
          <RefreshControl
            refreshing={bookings.isRefetching}
            onRefresh={() => void refetchAll()}
            colors={[c.accent]}
            progressBackgroundColor={c.surface}
          />
        }
      >
        {header}
        <View className="flex-row gap-3">
          <Stat
            icon={<ClipboardList color={c.info} size={20} />}
            label={t('today.pending')}
            value={requests.data ? String(requests.data.length) : requests.isError ? '–' : null}
            onPress={() => router.navigate('/requests')}
          />
          <Stat
            icon={<Wallet color={c.accent} size={20} />}
            label={t('today.advanceMonth')}
            value={
              advance.data !== undefined ? formatINR(advance.data) : advance.isError ? '–' : null
            }
          />
        </View>
        <View className="flex-row gap-3 pt-3">
          <View className="flex-1">
            <Button
              variant="secondary"
              label={t('today.block')}
              icon={<CalendarOff color={c.ink} size={18} />}
              onPress={() => blockSheet.current?.present()}
            />
          </View>
          <View className="flex-1">
            <Button
              variant="secondary"
              label={t('today.walkIn')}
              icon={<UserPlus color={c.ink} size={18} />}
              onPress={() => router.push('/manage/walk-in')}
            />
          </View>
        </View>
        <View className="pt-3">
          <Button
            variant="ghost"
            label={t('today.newHall')}
            icon={<Plus color={c.ink} size={18} />}
            onPress={() => router.push('/manage/hall/new/basics')}
          />
        </View>

        {payments.data?.length ? (
          <>
            <SectionHeader title={t('today.verifyTitle')} />
            <View className="pt-2">
              <PaymentVerifyList
                items={payments.data.map((p) => toVerifyItem(p, tzOf(p.b.hall_id)))}
                now={now}
              />
            </View>
          </>
        ) : null}
        {refunds.data?.length ? (
          <>
            <SectionHeader title={t('today.refundsTitle')} />
            <View className="pt-2">
              <RefundSendList
                items={refunds.data.map((r) => toRefundItem(r, tzOf(r.b.hall_id)))}
                now={now}
              />
            </View>
          </>
        ) : null}

        <SectionHeader title={t('today.todayTitle')} />
        {bookings.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : bookings.isError ? (
          <View className="gap-2 py-2">
            <Text tone="danger">{errorMessage(bookings.error)}</Text>
            <Button
              variant="secondary"
              label={t('common.retry')}
              onPress={() => void bookings.refetch()}
            />
          </View>
        ) : todays.length === 0 ? (
          <Text tone="muted" className="py-2">
            {t('today.nothingToday')}
          </Text>
        ) : (
          <View className="pt-2">
            {todays.map((b) => (
              <ManagerBookingRow
                key={b.id}
                b={b}
                timezone={tzOf(b.hall_id)}
                showDate={false}
                showHall={many}
              />
            ))}
          </View>
        )}

        <SectionHeader title={t('today.weekTitle')} />
        {bookings.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : later.length === 0 && !bookings.isError ? (
          <Text tone="muted" className="py-2">
            {t('today.nothingWeek')}
          </Text>
        ) : (
          later.map((d) => (
            <View key={d} className="pt-2">
              <Text variant="secondary" tone="muted" className="pb-2 font-semibold">
                {formatDay(d)}
              </Text>
              {days.get(d)!.map((b) => (
                <ManagerBookingRow
                  key={b.id}
                  b={b}
                  timezone={tzOf(b.hall_id)}
                  showDate={false}
                  showHall={many}
                />
              ))}
            </View>
          ))
        )}

        <SectionHeader title={t('today.balanceTitle')} />
        {balances.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : balances.isError ? (
          <Text tone="danger" className="py-2">
            {errorMessage(balances.error)}
          </Text>
        ) : balances.data.length === 0 ? (
          <Text tone="muted" className="py-2">
            {t('today.noBalances')}
          </Text>
        ) : (
          <View className="pt-2">
            {balances.data.map((b) => (
              <ManagerBookingRow
                key={b.id}
                b={b}
                timezone={tzOf(b.hall_id)}
                showHall={many}
                amount={
                  b.balance_due_at
                    ? t('today.balanceDueBy', {
                        amount: formatINR(b.balance_paise),
                        date: formatDate(b.balance_due_at, tzOf(b.hall_id)),
                      })
                    : formatINR(b.balance_paise)
                }
              />
            ))}
          </View>
        )}
      </ScrollView>
      <Sheet ref={blockSheet}>
        <BlockSheetContent
          halls={halls.data ?? []}
          hallId={null}
          date={null}
          onDone={() => blockSheet.current?.dismiss()}
        />
      </Sheet>
    </Screen>
  );
}
