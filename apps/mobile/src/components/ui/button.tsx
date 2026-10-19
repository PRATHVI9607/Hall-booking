import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { useColors } from '@/theme/hooks';

import { PressableScale } from './pressable-scale';
import { Text, type TextTone } from './text';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const container: Record<ButtonVariant, string> = {
  primary: 'bg-accent',
  secondary: 'bg-surface border border-line',
  ghost: 'bg-transparent',
  danger: 'bg-danger',
};
const labelTone: Record<ButtonVariant, TextTone & ('ink' | 'accent' | 'accent-ink')> = {
  primary: 'accent-ink',
  secondary: 'ink',
  ghost: 'accent',
  danger: 'accent-ink',
};

export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  /** Defaults to `label`; set when the visible text needs more context. */
  accessibilityLabel?: string;
  className?: string;
};

export function Button({
  label: text,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  accessibilityLabel,
  className = '',
}: ButtonProps) {
  const c = useColors();
  const inactive = disabled || loading;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? text}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      className={`min-h-12 flex-row items-center justify-center rounded-input px-5 ${container[variant]} ${disabled ? 'opacity-50' : ''} ${className}`}
    >
      {loading ? (
        <ActivityIndicator color={c[labelTone[variant]]} />
      ) : (
        <View className="shrink flex-row items-center gap-2">
          {icon}
          <Text tone={labelTone[variant]} className="shrink text-center font-semibold">
            {text}
          </Text>
        </View>
      )}
    </PressableScale>
  );
}
