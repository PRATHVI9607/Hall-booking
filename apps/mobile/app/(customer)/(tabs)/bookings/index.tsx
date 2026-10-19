import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import CalendarCheck from 'lucide-react-native/icons/calendar-check';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useMyBookings } from '@/features/bookings/hooks';
import { bookingSegment, type Segment, SEGMENTS } from '@/features/bookings/segments';
import type { BookingListItem } from '@/features/bookings/types';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatINR, formatTimeRange } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { useAuthStore } from '@/stores/auth';
import { useColors } from '@/theme/hooks';

const BookingRow = memo(function BookingRow({
  b,
  onPress,
}: {
  b: BookingListItem;
  onPress: (id: string) => void;
}) {
  const { t } = useTranslation();
  const tz = b.hall?.timezone ?? 'Asia/Kolkata';
  const when = `${formatDate(b.starts_at, tz)} · ${formatTimeRange(b.starts_at, b.ends_at, tz)}`;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${b.hall?.name ?? ''}, ${when}, ${t(`status.booking.${b.status}`)}, ${b.code}`}
      onPress={() => onPress(b.id)}
      className="mb-3 gap-2 rounded-card border border-line bg-surface p-4"
    >
      <View className="flex-row items-start justify-between gap-3">
        <Text className="flex-1 font-semibold" numberOfLines={2}>
          {b.hall?.name ?? t('bookings.hallUnavailable')}
        </Text>
        <Badge kind="booking" status={b.status} />
      </View>
      <Text variant="secondary" style={{ fontVariant: ['tabular-nums'] }}>
        {when}
      </Text>
      <View className="flex-row justify-between">
        <Text variant="caption" tone="muted">
          {`${b.code} · ${b.event_type}`}
        </Text>
        <Text variant="caption" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
          {formatINR(b.total_paise)}
        </Text>
      </View>
    </PressableScale>
  );
});

export default function Bookings() {
  const { t } = useTranslation();
  const c = useColors();
  const signedIn = useAuthStore((s) => !!s.session);
  const [segment, setSegment] = useState<Segment>('upcoming');
  const bookings = useMyBookings();
  const onPress = useCallback(
    (id: string) => router.push({ pathname: '/booking/[id]', params: { id } }),
    [],
  );

  const now = useNow(60_000);
  const grouped = useMemo(() => {
    const out: Record<Segment, BookingListItem[]> = {
      upcoming: [],
      pending: [],
      past: [],
      cancelled: [],
    };
    for (const b of bookings.data ?? []) out[bookingSegment(b, now)].push(b);
    // Upcoming and pending read soonest first; past and cancelled newest first (query order).
    out.upcoming.reverse();
    out.pending.reverse();
    return out;
  }, [bookings.data, now]);

  if (!signedIn) {
    return (
      <Screen>
        <EmptyState
          icon={<CalendarCheck color={c.accent} size={40} />}
          title={t('bookings.signedOutTitle')}
          body={t('bookings.signedOutBody')}
          actionLabel={t('auth.signIn')}
          onAction={() => router.push({ pathname: '/sign-in', params: { next: '/bookings' } })}
        />
      </Screen>
    );
  }

  const items = grouped[segment];
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header" className="pb-3 pt-2">
        {t('tabs.bookings')}
      </Text>
      <View accessibilityRole="tablist" className="mb-3 flex-row rounded-input bg-surface-2 p-1">
        {SEGMENTS.map((s) => {
          const on = s === segment;
          const count = grouped[s].length;
          return (
            <Pressable
              key={s}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${t(`bookings.segment.${s}`)}, ${count}`}
              onPress={() => setSegment(s)}
              className={`min-h-11 flex-1 items-center justify-center rounded-badge ${on ? 'bg-surface' : ''}`}
            >
              <Text
                variant="secondary"
                tone={on ? 'ink' : 'muted'}
                className={on ? 'font-semibold' : ''}
                numberOfLines={1}
              >
                {t(`bookings.segment.${s}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View className="-mx-gutter flex-1">
        <FlashList
          data={items}
          keyExtractor={(b) => b.id}
          renderItem={({ item }) => <BookingRow b={item} onPress={onPress} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          refreshControl={
            <RefreshControl
              refreshing={bookings.isRefetching}
              onRefresh={() => void bookings.refetch()}
              colors={[c.accent]}
              progressBackgroundColor={c.surface}
            />
          }
          ListEmptyComponent={
            bookings.isPending ? (
              <View className="gap-3">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
              </View>
            ) : bookings.isError && !bookings.data ? (
              <EmptyState
                title={t('bookings.errorTitle')}
                body={errorMessage(bookings.error)}
                actionLabel={t('common.retry')}
                onAction={() => void bookings.refetch()}
              />
            ) : (
              <EmptyState
                title={t(`bookings.empty.${segment}`)}
                actionLabel={
                  segment === 'upcoming' || segment === 'pending'
                    ? t('bookings.findHall')
                    : undefined
                }
                onAction={() => router.navigate('/explore')}
              />
            )
          }
        />
      </View>
    </Screen>
  );
}
