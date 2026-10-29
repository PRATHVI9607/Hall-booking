import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TopBar } from '@/components/ui/top-bar';

// TODO(user): confirm the grievance officer's name and email (PRD §14.2, DPDP Act).
export const GRIEVANCE_EMAIL = 'mantapa.app@gmail.com';

export default function Help() {
  const { t } = useTranslation();
  return (
    <Screen scroll className="gap-4 pb-section">
      <TopBar title={t('profile.help')} />
      <Card className="gap-2">
        <Text variant="heading">{t('help.bookingTitle')}</Text>
        <Text variant="secondary" tone="muted">
          {t('help.bookingBody')}
        </Text>
      </Card>
      <Card className="gap-3">
        <Text variant="heading">{t('help.grievanceTitle')}</Text>
        <Text variant="secondary" tone="muted">
          {t('help.grievanceBody')}
        </Text>
        <Text selectable className="font-semibold">
          {GRIEVANCE_EMAIL}
        </Text>
        <View>
          <Button
            variant="secondary"
            label={t('help.email')}
            onPress={() =>
              void Linking.openURL(
                `mailto:${GRIEVANCE_EMAIL}?subject=${encodeURIComponent('Eventora')}`,
              )
            }
          />
        </View>
      </Card>
    </Screen>
  );
}
