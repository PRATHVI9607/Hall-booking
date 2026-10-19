import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { authErrorMessage, signOut, verifyTotp } from '@/features/auth/api';
import { AuthHeader, FormError } from '@/features/auth/auth-header';
import { finishAuth } from '@/features/auth/gate';

/** 6-digit authenticator code after the password, when TOTP is enrolled (PRD §4.2). */
export default function Mfa() {
  const { t } = useTranslation();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verify = async (value = code) => {
    if (!/^\d{6}$/.test(value)) {
      setError(t('auth.mfaInvalid'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await verifyTotp(value);
      finishAuth(next);
    } catch (err) {
      setError(authErrorMessage(err));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll edges={['top', 'bottom']} className="pb-section pt-section">
      <AuthHeader title={t('auth.mfa')} body={t('auth.mfaBody')} />
      <View className="gap-4">
        <FormError message={error} />
        <Input
          label={t('auth.mfaCode')}
          value={code}
          onChangeText={(v) => {
            const digits = v.replace(/\D/g, '').slice(0, 6);
            setCode(digits);
            if (digits.length === 6) void verify(digits);
          }}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          autoFocus
          maxLength={6}
          className="min-h-12 flex-1 px-4 font-sans text-title tracking-[8px] text-ink"
        />
        <Button label={t('auth.verify')} onPress={() => verify()} loading={busy} />
        <Button
          variant="ghost"
          label={t('auth.useAnotherAccount')}
          onPress={async () => {
            await signOut();
            finishAuth('/sign-in');
          }}
        />
      </View>
    </Screen>
  );
}
