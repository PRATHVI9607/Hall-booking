import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Logo } from '@/components/brand/logo';
import { LanguageSwitch } from '@/components/domain/language-switch';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { GoogleButton } from '@/features/auth/google-button';
import { markWelcomeSeen } from '@/features/auth/welcome';

/** First launch only (app/index.tsx). Every action replaces this screen. */
export default function Welcome() {
  const { t } = useTranslation();
  useEffect(markWelcomeSeen, []);
  return (
    <Screen edges={['top', 'bottom']} className="justify-between py-section">
      <View className="flex-1 justify-center gap-4">
        <Logo size={220} label={t('welcome.brand')} />
        <Text variant="display" accessibilityRole="header">
          {t('welcome.title')}
        </Text>
        <Text tone="muted">{t('welcome.body')}</Text>
      </View>
      <View className="gap-3">
        <LanguageSwitch />
        <Button label={t('auth.signUp')} onPress={() => router.replace('/sign-up')} />
        <Button
          variant="secondary"
          label={t('auth.signIn')}
          onPress={() => router.replace('/sign-in')}
        />
        <GoogleButton />
        <Button
          variant="ghost"
          label={t('welcome.browse')}
          onPress={() => router.replace('/explore')}
        />
      </View>
    </Screen>
  );
}
