import { Image } from 'expo-image';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import ImageOff from 'lucide-react-native/icons/image-off';
import Star from 'lucide-react-native/icons/star';
import Users from 'lucide-react-native/icons/users';
import { memo } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import type { HallSummary } from '@/features/halls/types';
import { formatINR } from '@/lib/format';
import { photoUrl } from '@/lib/photos';
import { formatDay } from '@mantapa/shared';
import { useColors, useReduceMotion } from '@/theme/hooks';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The text bits of a hall card; also used for its accessibility label. */
export function hallCardText(hall: HallSummary, t: Translate) {
  return {
    place: [hall.locality, hall.city].filter(Boolean).join(', '),
    distance:
      hall.distance_km === null
        ? null
        : t('hall.distance', {
            km: hall.distance_km < 10 ? hall.distance_km.toFixed(1) : Math.round(hall.distance_km),
          }),
    capacity: hall.min_guests
      ? t('hall.capacityRange', { min: hall.min_guests, max: hall.max_guests })
      : t('hall.capacityUpTo', { max: hall.max_guests }),
    price:
      hall.from_price_paise === null
        ? null
        : t(hall.price_unit === 'hour' ? 'hall.fromPerHour' : 'hall.fromPerSession', {
            price: formatINR(hall.from_price_paise),
          }),
    rating:
      hall.rating_count > 0 && hall.rating_avg !== null
        ? t('hall.rating', { avg: Number(hall.rating_avg).toFixed(1), count: hall.rating_count })
        : t('hall.noRatings'),
    nextFree: hall.next_free_date
      ? t('hall.nextFree', { date: formatDay(hall.next_free_date) })
      : t('hall.noFreeSoon'),
  };
}

export const HallCard = memo(function HallCard({
  hall,
  onPress,
}: {
  hall: HallSummary;
  onPress: (id: string) => void;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const reduceMotion = useReduceMotion();
  const text = hallCardText(hall, t);
  const label = [
    hall.name,
    text.place,
    text.distance,
    text.capacity,
    text.price,
    text.rating,
    text.nextFree,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onPress(hall.id)}
      className="overflow-hidden rounded-card border border-line bg-surface"
    >
      <View className="aspect-[3/2] w-full items-center justify-center bg-surface-2">
        {hall.cover ? (
          <Image
            source={{ uri: photoUrl(hall.cover.thumb_path) }}
            placeholder={hall.cover.blurhash ? { blurhash: hall.cover.blurhash } : undefined}
            contentFit="cover"
            transition={reduceMotion ? 0 : 200}
            recyclingKey={hall.id}
            style={{ position: 'absolute', inset: 0 }}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <ImageOff color={c['ink-muted']} size={28} />
        )}
      </View>
      <View className="gap-1 p-4">
        <View className="flex-row items-start justify-between gap-3">
          <Text variant="heading" numberOfLines={2} className="flex-1">
            {hall.name}
          </Text>
          <View className="flex-row items-center gap-1 pt-0.5">
            <Star color={c.warn} fill={hall.rating_count > 0 ? c.warn : 'transparent'} size={14} />
            <Text
              variant="secondary"
              className="font-semibold"
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {hall.rating_count > 0 && hall.rating_avg !== null
                ? `${Number(hall.rating_avg).toFixed(1)} (${hall.rating_count})`
                : t('hall.new')}
            </Text>
          </View>
        </View>
        {text.place || text.distance ? (
          <Text variant="secondary" tone="muted" numberOfLines={1}>
            {[text.place, text.distance].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        <View className="mt-1 flex-row items-center gap-1.5">
          <Users color={c['ink-muted']} size={14} />
          <Text variant="secondary" tone="muted">
            {text.capacity}
          </Text>
        </View>
        <View className="mt-2 flex-row items-end justify-between gap-3">
          {text.price ? (
            <Text className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>
              {text.price}
            </Text>
          ) : (
            <View />
          )}
          <View className="flex-row items-center gap-1">
            <CalendarDays color={c.accent} size={14} />
            <Text variant="caption" tone="accent" className="font-semibold">
              {text.nextFree}
            </Text>
          </View>
        </View>
        {hall.requires_approval ? (
          <Text variant="caption" tone="muted">
            {t('hall.requestToBook')}
          </Text>
        ) : null}
      </View>
    </PressableScale>
  );
});
