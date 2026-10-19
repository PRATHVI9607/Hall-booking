import { zodResolver } from '@hookform/resolvers/zod';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { FormInput } from '@/components/ui/form-input';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { authErrorMessage, updatePassword } from '@/features/auth/api';
import { AuthHeader, FormError } from '@/features/auth/auth-header';
import { recoveryCode } from '@/features/auth/recovery';
import { StrengthMeter } from '@/features/auth/strength-meter';
import i18n from '@/i18n';
import { supabase } from '@/lib/supabase';

const schema = z.object({
  password: z.string().min(8, i18n.t('validation.passwordMin')).max(72),
});

/** Target of the password-reset email (mantapa://reset-password). */
export default function ResetPassword() {
  const { t } = useTranslation();
  const url = Linking.useLinkingURL();
  const code = useMemo(() => recoveryCode(url), [url]);
  const [session, setSessionState] = useState<'loading' | 'ready' | 'invalid'>('loading');
  const state = code ? session : 'invalid';
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { password: '' },
  });
  const password = useWatch({ control, name: 'password' });

  useEffect(() => {
    if (!code) return;
    // Fails unless this device requested the reset (PKCE code verifier in storage).
    void supabase.auth
      .exchangeCodeForSession(code)
      .then(({ error: e }) => setSessionState(e ? 'invalid' : 'ready'));
  }, [code]);

  const submit = handleSubmit(async (v) => {
    setError(null);
    try {
      await updatePassword(v.password);
      toast(t('auth.passwordUpdated'));
      router.replace('/explore');
    } catch (err) {
      setError(authErrorMessage(err));
    }
  });

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} className="gap-4 pt-section">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-12 w-full" />
      </Screen>
    );
  }
  if (state === 'invalid') {
    return (
      <Screen edges={['top', 'bottom']}>
        <EmptyState
          title={t('auth.resetInvalidTitle')}
          body={t('auth.resetInvalidBody')}
          actionLabel={t('auth.sendLink')}
          onAction={() => router.replace('/forgot')}
        />
      </Screen>
    );
  }
  return (
    <Screen scroll edges={['top', 'bottom']} className="pb-section pt-section">
      <AuthHeader title={t('auth.newPasswordTitle')} />
      <View className="gap-4">
        <FormError message={error} />
        <FormInput
          control={control}
          name="password"
          label={t('auth.newPassword')}
          secure
          autoComplete="new-password"
        />
        <StrengthMeter password={password} />
        <Button label={t('auth.savePassword')} onPress={submit} loading={formState.isSubmitting} />
      </View>
    </Screen>
  );
}
