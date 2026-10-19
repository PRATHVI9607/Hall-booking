import { NOTIFICATION_CATEGORIES, type NotificationCategory } from '@mantapa/shared';
import { Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { useProfile, useUpdateProfile } from '@/features/profile/api';
import { errorMessage } from '@/lib/errors';
import { useColors } from '@/theme/hooks';

/** Push preferences per category (profiles.notification_prefs). The inbox always gets everything. */
export default function NotificationPrefsScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const profile = useProfile();
  const update = useUpdateProfile();
  const prefs = profile.data?.notification_prefs ?? {};

  const toggle = (cat: NotificationCategory, on: boolean) =>
    update.mutate(
      { notification_prefs: { ...prefs, [cat]: on } },
      { onError: (err) => toast.error(errorMessage(err)) },
    );

  return (
    <Screen scroll className="gap-2 pb-section">
      <TopBar title={t('profile.notifications')} />
      <Text variant="secondary" tone="muted" className="pb-2">
        {t('prefs.intro')}
      </Text>
      {profile.isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        NOTIFICATION_CATEGORIES.map((cat) => (
          <View
            key={cat}
            className="min-h-14 flex-row items-center gap-3 border-b border-line py-2"
          >
            <View className="flex-1">
              <Text>{t(`prefs.${cat}.title`)}</Text>
              <Text variant="caption" tone="muted">
                {t(`prefs.${cat}.body`)}
              </Text>
            </View>
            <Switch
              accessibilityLabel={t(`prefs.${cat}.title`)}
              value={prefs[cat] !== false}
              onValueChange={(on) => toggle(cat, on)}
              trackColor={{ true: c.accent, false: c.line }}
              thumbColor={c.surface}
            />
          </View>
        ))
      )}
    </Screen>
  );
}
