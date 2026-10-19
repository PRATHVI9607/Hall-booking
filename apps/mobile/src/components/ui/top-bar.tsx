import { router } from 'expo-router';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useColors } from '@/theme/hooks';

import { Text } from './text';

type TopBarProps = {
  title?: string;
  /** e.g. "Step 2 of 3" under the title. */
  subtitle?: string;
  right?: ReactNode;
  /** Defaults to router.back(), or Explore when there is nothing to go back to. */
  onBack?: () => void;
};

/** Back button + title for pushed screens (tabs have no top bar). */
export function TopBar({ title, subtitle, right, onBack }: TopBarProps) {
  const { t } = useTranslation();
  const c = useColors();
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/explore')));
  return (
    <View className="-mx-gutter min-h-14 flex-row items-center pr-gutter">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        onPress={back}
        className="h-12 w-12 items-center justify-center"
      >
        <ChevronLeft color={c.ink} size={24} />
      </Pressable>
      <View className="flex-1">
        {title ? (
          <Text variant="heading" accessibilityRole="header" numberOfLines={1}>
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text variant="caption" tone="muted">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}
