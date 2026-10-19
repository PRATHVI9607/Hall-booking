import WifiOff from 'lucide-react-native/icons/wifi-off';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useIsOnline } from '@/lib/network';
import { useColors } from '@/theme/hooks';

import { Text } from './text';

/** `label` overrides the default copy, e.g. Explore's "Offline · showing saved results". */
export function OfflineBanner({ label }: { label?: string }) {
  const online = useIsOnline();
  const { t } = useTranslation();
  const c = useColors();
  if (online) return null;
  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className="flex-row items-center gap-2 bg-surface-2 px-gutter py-2"
    >
      <WifiOff color={c['ink-muted']} size={16} />
      <Text variant="secondary" tone="muted">
        {label ?? t('offline.banner')}
      </Text>
    </View>
  );
}
