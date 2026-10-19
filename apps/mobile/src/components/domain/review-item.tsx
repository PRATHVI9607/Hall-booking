import Flag from 'lucide-react-native/icons/flag';
import { memo } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/text';
import type { PublicReview } from '@/features/halls/types';
import { useColors } from '@/theme/hooks';

import { RatingStars } from './rating-stars';

/** A public 4–5★ review: rating, first name + initial, month, comment, report action. */
export const ReviewItem = memo(function ReviewItem({
  review,
  onReport,
}: {
  review: PublicReview;
  onReport?: (review: PublicReview) => void;
}) {
  const { t } = useTranslation();
  const c = useColors();
  return (
    <View className="gap-1 border-b border-line py-3">
      <View className="flex-row items-center gap-2">
        <RatingStars value={review.rating} size={14} />
        <Text variant="caption" tone="muted" className="flex-1">
          {review.reviewer} · {review.month}
        </Text>
        {onReport ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('reviews.report')}
            onPress={() => onReport(review)}
            hitSlop={8}
            className="h-10 w-10 items-center justify-center"
          >
            <Flag color={c['ink-muted']} size={16} />
          </Pressable>
        ) : null}
      </View>
      {review.comment ? <Text variant="secondary">{review.comment}</Text> : null}
    </View>
  );
});
