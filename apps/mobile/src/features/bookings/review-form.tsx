import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { RatingStars } from '@/components/domain/rating-stars';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';

type Props = {
  initial?: { rating: number; comment: string | null };
  onSubmit: (v: { rating: number; comment: string }) => void;
  busy: boolean;
  error: string | null;
};

/** Rating + comment with the mandatory visibility disclosure shown before submit (PRD §7). */
export function ReviewForm({ initial, onSubmit, busy, error }: Props) {
  const { t } = useTranslation();
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [comment, setComment] = useState(initial?.comment ?? '');
  const [touched, setTouched] = useState(false);
  return (
    <View className="gap-5">
      <View className="gap-1">
        <Text className="font-semibold">{t('review.ratingLabel')}</Text>
        <RatingStars value={rating} size={32} onChange={setRating} />
        {touched && rating === 0 ? (
          <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
            {t('review.pickRating')}
          </Text>
        ) : null}
      </View>
      <Input
        label={t('review.commentLabel')}
        value={comment}
        onChangeText={setComment}
        multiline
        maxLength={1000}
        placeholder={t('review.commentPlaceholder')}
        textAlignVertical="top"
        className="min-h-28 flex-1 px-4 py-3 font-sans text-body text-ink"
      />
      <View className="rounded-input bg-surface-2 p-3" accessibilityRole="text">
        <Text variant="secondary">{t('review.disclosure')}</Text>
      </View>
      {error ? (
        <Text variant="secondary" tone="danger" accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      <Button
        label={t(initial ? 'review.update' : 'review.submit')}
        loading={busy}
        onPress={() => {
          setTouched(true);
          if (rating > 0) onSubmit({ rating, comment: comment.trim() });
        }}
      />
    </View>
  );
}
