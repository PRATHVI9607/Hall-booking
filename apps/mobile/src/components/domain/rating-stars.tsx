import Star from 'lucide-react-native/icons/star';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useColors } from '@/theme/hooks';

type DisplayProps = { value: number; size?: number; onChange?: undefined };
type InputProps = { value: number; size?: number; onChange: (rating: number) => void };

/**
 * Read-only stars (rounded to the nearest whole star; the label carries the exact value), or a
 * 1–5 picker with 48dp targets when `onChange` is set.
 */
export function RatingStars({ value, size = 16, onChange }: DisplayProps | InputProps) {
  const { t } = useTranslation();
  const c = useColors();
  const star = (n: number) => {
    const on = n <= Math.round(value);
    return (
      <Star size={size} color={on ? c.warn : c['ink-muted']} fill={on ? c.warn : 'transparent'} />
    );
  };

  if (!onChange) {
    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={t('rating.outOfFive', { value: Number(value.toFixed(1)) })}
        className="flex-row gap-0.5"
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <View key={n}>{star(n)}</View>
        ))}
      </View>
    );
  }

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('rating.pick')} className="flex-row">
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          accessibilityRole="radio"
          accessibilityLabel={t('rating.stars', { count: n })}
          accessibilityState={{ checked: value === n }}
          onPress={() => onChange(n)}
          className="h-12 w-12 items-center justify-center"
        >
          {star(n)}
        </Pressable>
      ))}
    </View>
  );
}
