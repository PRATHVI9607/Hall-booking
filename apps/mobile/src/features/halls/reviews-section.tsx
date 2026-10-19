import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { RatingStars } from '@/components/domain/rating-stars';
import { ReviewItem } from '@/components/domain/review-item';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { errorMessage } from '@/lib/errors';
import { useAuthStore } from '@/stores/auth';

import { usePublicReviews, useReportReview } from './hooks';
import type { PublicReview } from './types';

const REASONS = ['spam', 'offensive', 'personal', 'unrelated'] as const;

/** Public rating header + mandatory disclosure (PRD §7, F9) + 4–5★ reviews. */
export function ReviewsSection({
  hallId,
  avg,
  count,
}: {
  hallId: string;
  avg: number | null;
  count: number;
}) {
  const { t } = useTranslation();
  const reviews = usePublicReviews(hallId);
  const report = useReportReview(hallId);
  const sheet = useRef<BottomSheetModal>(null);
  const [target, setTarget] = useState<PublicReview | null>(null);
  const [reason, setReason] = useState<(typeof REASONS)[number] | null>(null);
  const items = reviews.data?.pages.flatMap((p) => p.items) ?? [];

  const onReport = (r: PublicReview) => {
    if (!useAuthStore.getState().session) {
      router.push({ pathname: '/sign-in', params: { next: `/hall/${hallId}` } });
      return;
    }
    setTarget(r);
    setReason(null);
    sheet.current?.present();
  };

  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-2" accessible>
        <Text variant="title" style={{ fontVariant: ['tabular-nums'] }}>
          {count > 0 && avg !== null ? Number(avg).toFixed(1) : '–'}
        </Text>
        <View>
          <RatingStars value={avg ?? 0} />
          <Text variant="caption" tone="muted">
            {t('reviews.publicRating')} · {t('reviews.count', { count })}
          </Text>
        </View>
      </View>
      <Text variant="secondary" tone="muted">
        {t('reviews.disclosure')}
      </Text>
      {reviews.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : items.length === 0 ? (
        <Text variant="secondary" tone="muted" className="py-2">
          {t('reviews.none')}
        </Text>
      ) : (
        items.map((r) => <ReviewItem key={r.ref} review={r} onReport={onReport} />)
      )}
      {reviews.hasNextPage ? (
        <Button
          variant="ghost"
          label={t('reviews.more')}
          loading={reviews.isFetchingNextPage}
          onPress={() => void reviews.fetchNextPage()}
        />
      ) : null}
      <Sheet ref={sheet}>
        <View className="gap-4 pt-2">
          <Text variant="heading" accessibilityRole="header">
            {t('reviews.reportTitle')}
          </Text>
          <Text variant="secondary" tone="muted">
            {t('reviews.reportBody')}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {REASONS.map((r) => (
              <Chip
                key={r}
                label={t(`reviews.reason.${r}`)}
                selected={reason === r}
                onPress={() => setReason(r)}
              />
            ))}
          </View>
          <Button
            label={t('reviews.sendReport')}
            disabled={!reason}
            loading={report.isPending}
            onPress={() =>
              target &&
              reason &&
              report.mutate(
                { ref: target.ref, reason: t(`reviews.reason.${reason}`) },
                {
                  onSuccess: () => {
                    sheet.current?.dismiss();
                    toast(t('reviews.reportSent'));
                  },
                  onError: (err) => toast.error(errorMessage(err)),
                },
              )
            }
          />
        </View>
      </Sheet>
    </View>
  );
}
