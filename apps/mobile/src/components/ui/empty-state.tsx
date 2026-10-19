import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Button } from './button';
import { Text } from './text';

type EmptyStateProps = {
  title: string;
  body?: string;
  icon?: ReactNode;
  /** Empty states invite action (PRD §13.5). */
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyState({ title, body, icon, actionLabel, onAction }: EmptyStateProps) {
  return (
    <View className="flex-1 items-center justify-center gap-3 px-gutter py-section">
      {icon}
      <Text variant="heading" accessibilityRole="header" className="text-center">
        {title}
      </Text>
      {body ? (
        <Text tone="muted" className="text-center">
          {body}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} className="mt-2" />
      ) : null}
    </View>
  );
}
