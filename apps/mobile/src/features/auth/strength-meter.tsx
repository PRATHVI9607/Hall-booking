import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/text';

import { passwordStrength } from './password-strength';

const FILL = ['bg-line', 'bg-danger', 'bg-warn', 'bg-accent', 'bg-accent'];

/** Four segments plus a word, so strength is never color alone. */
export function StrengthMeter({ password }: { password: string }) {
  const { t } = useTranslation();
  if (!password) return null;
  const score = passwordStrength(password);
  const label = t(`auth.strength.${score}`);
  return (
    <View
      accessible
      accessibilityLabel={t('auth.strengthLabel', { label })}
      accessibilityLiveRegion="polite"
      className="flex-row items-center gap-2"
    >
      <View className="flex-1 flex-row gap-1">
        {[1, 2, 3, 4].map((n) => (
          <View
            key={n}
            className={`h-1 flex-1 rounded-full ${n <= score ? FILL[score] : 'bg-line'}`}
          />
        ))}
      </View>
      <Text variant="caption" tone="muted" className="w-24 text-right">
        {label}
      </Text>
    </View>
  );
}
