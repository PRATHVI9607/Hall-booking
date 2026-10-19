import { useLocalSearchParams } from 'expo-router';
import MailWarning from 'lucide-react-native/icons/mail-warning';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { authErrorMessage, refreshEmailVerified, resendVerification } from '@/features/auth/api';
import { FormError } from '@/features/auth/auth-header';
import { finishAuth } from '@/features/auth/gate';
import { useAuthStore } from '@/stores/auth';
import { useColors } from '@/theme/hooks';

/** Booking needs a verified email; browsing doesn't (PRD §4.2). */
export default function VerifyEmail() {
  const { t } = useTranslation();
  const c = useColors();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const email = useAuthStore((s) => s.user?.email ?? '');
  const [busy, setBusy] = useState<'check' | 'resend' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const check = async () => {
    setBusy('check');
    setError(null);
    try {
      if (await refreshEmailVerified()) finishAuth(next);
      else setError(t('auth.notVerifiedYet'));
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const resend = async () => {
    setBusy('resend');
    try {
      await resendVerification(email);
      toast(t('auth.verificationResent'));
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar />
      <View className="flex-1 justify-center gap-4">
        <MailWarning color={c.accent} size={40} />
        <Text variant="title" accessibilityRole="header">
          {t('auth.verifyTitle')}
        </Text>
        <Text tone="muted">{t('auth.verifyBody', { email })}</Text>
        <FormError message={error} />
      </View>
      <View className="gap-3 pb-section">
        <Button label={t('auth.verifiedCheck')} onPress={check} loading={busy === 'check'} />
        <Button
          variant="secondary"
          label={t('auth.resend')}
          onPress={resend}
          loading={busy === 'resend'}
          disabled={!email}
        />
      </View>
    </Screen>
  );
}
