import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { FlashList } from '@shopify/flash-list';
import Flag from 'lucide-react-native/icons/flag';
import MessageSquare from 'lucide-react-native/icons/message-square';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { RatingStars } from '@/components/domain/rating-stars';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import {
  useFlagReview,
  useHallReviews,
  useMyHallIds,
  useRefetchOnFocus,
} from '@/features/manage/hooks';
import { NoHalls } from '@/features/manage/no-halls';
import { ReasonSheetContent } from '@/features/manage/reason-sheet';
import { monthlyTrend } from '@/features/manage/trend';
import { TrendChart } from '@/features/manage/trend-chart';
import type { ManagerReview } from '@/features/manage/types';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { useIsOnline } from '@/lib/network';
import { useColors } from '@/theme/hooks';

const RATINGS = [5, 4, 3, 2, 1] as const;

const ReviewRow = memo(function ReviewRow({
  r,
  timezone,
  hallName,
  onFlag,
}: {
  r: ManagerReview;
  timezone: string;
  hallName: string | null;
  onFlag: (r: ManagerReview) => void;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const hidden = r.moderation_status === 'hidden';
  return (
    <View className="mb-3 gap-2 rounded-card border border-line bg-surface p-4">
      <View className="flex-row items-center gap-2">
        <RatingStars value={r.rating} size={16} />
        <Text variant="caption" tone="muted" className="flex-1">
          {[formatDate(r.created_at, timezone), r.booking?.code, hallName]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {r.comment && !hidden ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('feedback.flag')}
            onPress={() => onFlag(r)}
            hitSlop={8}
            className="h-10 w-10 items-center justify-center"
          >
            <Flag color={c['ink-muted']} size={16} />
          </Pressable>
        ) : null}
      </View>
      {hidden ? (
        <Text variant="secondary" tone="muted">
          {t('feedback.hidden')}
        </Text>
      ) : r.comment ? (
        <Text variant="secondary">{r.comment}</Text>
      ) : (
        <Text variant="secondary" tone="muted">
          {t('feedback.noComment')}
        </Text>
      )}
      {r.rating <= 3 ? (
        <Text variant="caption" tone="muted">
          {t('feedback.private')}
        </Text>
      ) : null}
    </View>
  );
});

/** Every rating 1–5 for the manager's halls, monthly trend, filter, flag (PRD §4.3, §7). */
export default function Feedback() {
  const { t } = useTranslation();
  const c = useColors();
  const online = useIsOnline();
  const { halls, ids } = useMyHallIds();
  const reviews = useHallReviews(ids);
  const flag = useFlagReview();
  const [hallFilter, setHallFilter] = useState<string | null>(null);
  const [rating, setRating] = useState<number | null>(null);
  const [flagging, setFlagging] = useState<ManagerReview | null>(null);
  const [flagError, setFlagError] = useState<string | null>(null);
  const sheet = useRef<BottomSheetModal>(null);
  useRefetchOnFocus(reviews.refetch);

  const hallById = useMemo(() => new Map((halls.data ?? []).map((h) => [h.id, h])), [halls.data]);
  const tzOf = useCallback(
    (id: string) => hallById.get(id)?.timezone ?? 'Asia/Kolkata',
    [hallById],
  );
  const forHall = useMemo(
    () => (reviews.data ?? []).filter((r) => !hallFilter || r.hall_id === hallFilter),
    [reviews.data, hallFilter],
  );
  const trend = useMemo(() => monthlyTrend(forHall, tzOf), [forHall, tzOf]);
  const items = useMemo(
    () => (rating ? forHall.filter((r) => r.rating === rating) : forHall),
    [forHall, rating],
  );
  const counts = useMemo(() => {
    const out: Record<number, number> = {};
    for (const r of forHall) out[r.rating] = (out[r.rating] ?? 0) + 1;
    return out;
  }, [forHall]);
  const many = ids.length > 1;

  const onFlag = useCallback((r: ManagerReview) => {
    setFlagging(r);
    setFlagError(null);
    sheet.current?.present();
  }, []);

  const title = (
    <Text variant="title" accessibilityRole="header" className="pb-3 pt-2">
      {t('tabs.feedback')}
    </Text>
  );
  if (halls.isPending) {
    return (
      <Screen>
        {title}
        <Skeleton className="mb-3 h-36 w-full" />
        <Skeleton className="h-24 w-full" />
      </Screen>
    );
  }
  if (!ids.length) {
    return (
      <Screen>
        {title}
        <NoHalls error={halls.error} onRetry={() => void halls.refetch()} />
      </Screen>
    );
  }

  const header = (
    <View className="gap-3 pb-3">
      {title}
      {many ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2"
        >
          <Chip
            label={t('feedback.allHalls')}
            selected={!hallFilter}
            onPress={() => setHallFilter(null)}
          />
          {halls.data!.map((h) => (
            <Chip
              key={h.id}
              label={h.name}
              selected={hallFilter === h.id}
              onPress={() => setHallFilter(h.id)}
            />
          ))}
        </ScrollView>
      ) : null}
      <View className="gap-1 rounded-card border border-line bg-surface p-4">
        <Text variant="heading" accessibilityRole="header">
          {t('feedback.chartTitle')}
        </Text>
        {reviews.isPending ? <Skeleton className="h-32 w-full" /> : <TrendChart data={trend} />}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
      >
        <Chip
          label={t('feedback.all', { count: forHall.length })}
          selected={rating === null}
          onPress={() => setRating(null)}
        />
        {RATINGS.map((n) => (
          <Chip
            key={n}
            label={t('feedback.stars', { n, count: counts[n] ?? 0 })}
            selected={rating === n}
            onPress={() => setRating(rating === n ? null : n)}
          />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <Screen>
      <View className="-mx-gutter flex-1">
        <FlashList
          data={items}
          keyExtractor={(r) => r.id}
          ListHeaderComponent={header}
          renderItem={({ item }) => (
            <ReviewRow
              r={item}
              timezone={tzOf(item.hall_id)}
              hallName={many ? (hallById.get(item.hall_id)?.name ?? null) : null}
              onFlag={onFlag}
            />
          )}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          refreshControl={
            <RefreshControl
              refreshing={reviews.isRefetching}
              onRefresh={() => void reviews.refetch()}
              colors={[c.accent]}
              progressBackgroundColor={c.surface}
            />
          }
          ListEmptyComponent={
            reviews.isPending ? (
              <Skeleton className="h-24 w-full" />
            ) : reviews.isError ? (
              <EmptyState
                title={t('manage.loadFailed')}
                body={errorMessage(reviews.error)}
                actionLabel={t('common.retry')}
                onAction={() => void reviews.refetch()}
              />
            ) : (
              <EmptyState
                icon={<MessageSquare color={c.accent} size={36} />}
                title={rating ? t('feedback.emptyFiltered') : t('feedback.emptyTitle')}
                body={rating ? undefined : t('feedback.emptyBody')}
                actionLabel={rating ? t('feedback.clearFilter') : undefined}
                onAction={() => setRating(null)}
              />
            )
          }
        />
      </View>
      <Sheet ref={sheet} onDismiss={() => setFlagging(null)}>
        <ReasonSheetContent
          title={t('feedback.flagTitle')}
          body={t('feedback.flagBody')}
          label={t('feedback.flagReason')}
          suggestions={[
            t('feedback.flagAbusive'),
            t('feedback.flagPersonal'),
            t('feedback.flagFake'),
          ]}
          confirmLabel={t('feedback.flagConfirm')}
          maxLength={500}
          busy={flag.isPending}
          error={flagError}
          onCancel={() => sheet.current?.dismiss()}
          onConfirm={(reason) => {
            if (!flagging) return;
            if (!online) return setFlagError(errorMessage('NETWORK_OFFLINE'));
            flag.mutate(
              { hallId: flagging.hall_id, reviewId: flagging.id, reason },
              {
                onSuccess: () => {
                  sheet.current?.dismiss();
                  toast(t('feedback.flagged'));
                },
                onError: (err) => setFlagError(errorMessage(err)),
              },
            );
          }}
        />
      </Sheet>
    </Screen>
  );
}
