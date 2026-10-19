import BellRing from 'lucide-react-native/icons/bell-ring';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { useColors } from '@/theme/hooks';

import { dismissPushOffer, enablePush, shouldOfferPush } from './push';

/** Asks for push once, right after a first booking or request, when it's clearly useful. */
export function PushOffer() {
  const { t } = useTranslation();
  const c = useColors();
  const [visible, setVisible] = useState(shouldOfferPush);
  const [busy, setBusy] = useState(false);
  if (!visible) return null;
  return (
    <View className="gap-3 rounded-card border border-line bg-surface p-4">
      <View className="flex-row items-center gap-2">
        <BellRing color={c.accent} size={20} />
        <Text className="flex-1 font-semibold">{t('notifications.offerTitle')}</Text>
      </View>
      <Text variant="secondary" tone="muted">
        {t('notifications.offerBody')}
      </Text>
      <View className="flex-row gap-2">
        <Button
          variant="ghost"
          label={t('notifications.notNow')}
          className="flex-1"
          onPress={() => {
            dismissPushOffer();
            setVisible(false);
          }}
        />
        <Button
          label={t('notifications.turnOn')}
          className="flex-1"
          loading={busy}
          onPress={async () => {
            setBusy(true);
            const on = await enablePush().catch(() => false);
            setBusy(false);
            setVisible(false);
            if (on) toast(t('notifications.turnedOn'));
          }}
        />
      </View>
    </View>
  );
}
