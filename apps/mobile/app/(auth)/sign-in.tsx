import { zodResolver } from '@hookform/resolvers/zod';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Logo } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { FormInput } from '@/components/ui/form-input';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TopBar } from '@/components/ui/top-bar';
import { authErrorMessage, needsMfa, signInWithPassword } from '@/features/auth/api';
import { AuthHeader, FormError } from '@/features/auth/auth-header';
import { finishAuth } from '@/features/auth/gate';
import { GoogleButton } from '@/features/auth/google-button';
import i18n from '@/i18n';

const schema = z.object({
  email: z.email(i18n.t('validation.email')),
  password: z.string().min(1, i18n.t('validation.passwordRequired')),
});

export default function SignIn() {
  const { t } = useTranslation();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit(async ({ email, password }) => {
    setError(null);
    try {
      await signInWithPassword(email, password);
      if (await needsMfa()) router.replace({ pathname: '/mfa', params: next ? { next } : {} });
      else finishAuth(next);
    } catch (err) {
      setError(authErrorMessage(err));
    }
  });

  return (
    <Screen scroll edges={['top', 'bottom']} className="pb-section">
      <TopBar />
      <View className="pt-2">
        <Logo size={160} />
      </View>
      <AuthHeader title={t('auth.signInTitle')} body={next ? t('auth.signInToBook') : undefined} />
      <View className="gap-4">
        <FormError message={error} />
        <FormInput
          control={control}
          name="email"
          label={t('auth.email')}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
        />
        <FormInput
          control={control}
          name="password"
          label={t('auth.password')}
          secure
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={() => void submit()}
        />
        <Link href={{ pathname: '/forgot' }} asChild>
          <Text tone="accent" accessibilityRole="link" className="self-end py-3 font-semibold">
            {t('auth.forgotLink')}
          </Text>
        </Link>
        <Button label={t('auth.signIn')} onPress={submit} loading={formState.isSubmitting} />
        <GoogleButton next={next} />
        <Button
          variant="ghost"
          label={t('auth.noAccount')}
          onPress={() => router.replace({ pathname: '/sign-up', params: next ? { next } : {} })}
        />
      </View>
    </Screen>
  );
}
