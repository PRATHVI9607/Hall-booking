import type { ReactNode } from 'react';
import { View } from 'react-native';

import { PressableScale } from './pressable-scale';

type CardProps = {
  children: ReactNode;
  className?: string;
  /** Makes the whole card one touch target; then `accessibilityLabel` is required. */
  onPress?: () => void;
  accessibilityLabel?: string;
};

const base = 'rounded-card border border-line bg-surface p-4';

export function Card({ children, className = '', onPress, accessibilityLabel }: CardProps) {
  if (!onPress) return <View className={`${base} ${className}`}>{children}</View>;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      className={`${base} ${className}`}
    >
      {children}
    </PressableScale>
  );
}
