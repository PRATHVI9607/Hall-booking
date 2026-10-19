import Minus from 'lucide-react-native/icons/minus';
import Plus from 'lucide-react-native/icons/plus';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useColors } from '@/theme/hooks';

import { Text } from './text';

type StepperProps = {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
};

/** Number picker (guest count, hours). TalkBack: swipe up/down to adjust. */
export function Stepper({
  label,
  value,
  onChange,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  step = 1,
}: StepperProps) {
  const { t } = useTranslation();
  const c = useColors();
  const set = (next: number) => onChange(Math.min(max, Math.max(min, next)));
  const button = (dir: 1 | -1) => {
    const disabled = dir === 1 ? value >= max : value <= min;
    const Icon = dir === 1 ? Plus : Minus;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(dir === 1 ? 'common.increase' : 'common.decrease', { label })}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => set(value + dir * step)}
        className={`h-12 w-12 items-center justify-center rounded-input bg-surface-2 ${disabled ? 'opacity-40' : ''}`}
      >
        <Icon color={c.ink} size={20} />
      </Pressable>
    );
  };
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) =>
        set(value + (e.nativeEvent.actionName === 'increment' ? step : -step))
      }
      className="flex-row items-center justify-between gap-4"
    >
      <Text className="flex-1">{label}</Text>
      <View className="flex-row items-center gap-3">
        {button(-1)}
        <Text
          className="min-w-8 text-center font-semibold"
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {value}
        </Text>
        {button(1)}
      </View>
    </View>
  );
}
