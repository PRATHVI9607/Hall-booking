import { versionGate } from '@mantapa/shared';
import Constants from 'expo-constants';
import Download from 'lucide-react-native/icons/download';
import X from 'lucide-react-native/icons/x';
import { type ReactNode, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useColors } from '@/theme/hooks';

import { useAppConfig } from './api';

const currentVersion = Constants.expoConfig?.version ?? '0.0.0';

/**
 * PRD §12.3: below min_supported_version → blocking screen with the APK link; below
 * latest_version → dismissible banner (dismissed for this app session).
 */
export function VersionGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const c = useColors();
  const { data } = useAppConfig();
  const [dismissed, setDismissed] = useState(false);
  const gate = versionGate(currentVersion, {
    minSupported: data?.min_supported_version,
    latest: data?.latest_version,
  });
  const apkUrl = data?.latest_apk_url || undefined;
  const openApk = () => apkUrl && void Linking.openURL(apkUrl);

  if (gate === 'blocked') {
    return (
      <Screen edges={['top', 'bottom']}>
        <EmptyState
          icon={<Download color={c.accent} size={40} />}
          title={t('update.requiredTitle')}
          body={t('update.requiredBody')}
          actionLabel={apkUrl ? t('update.download') : undefined}
          onAction={openApk}
        />
      </Screen>
    );
  }

  return (
    <View className="flex-1">
      {children}
      {gate === 'update_available' && apkUrl && !dismissed ? (
        <View className="absolute inset-x-0 bottom-24 mx-gutter flex-row items-center gap-2 rounded-card border border-line bg-surface pl-4">
          <Text variant="secondary" className="flex-1">
            {t('update.availableBanner')}
          </Text>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t('update.availableAction')}
            onPress={openApk}
            className="min-h-12 justify-center px-2"
          >
            <Text variant="secondary" tone="accent" className="font-semibold">
              {t('update.availableAction')}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('update.dismiss')}
            onPress={() => setDismissed(true)}
            className="h-12 w-12 items-center justify-center"
          >
            <X color={c['ink-muted']} size={18} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
