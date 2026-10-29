import { zodResolver } from '@hookform/resolvers/zod';
import { signUpSchema } from '@mantapa/shared';
import { router, useLocalSearchParams } from 'expo-router';
import MailCheck from 'lucide-react-native/icons/mail-check';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Logo } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { FormInput } from '@/components/ui/form-input';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TopBar } from '@/components/ui/top-bar';
import { authErrorMessage, signUp } from '@/features/auth/api';
import { AuthHeader, FormError } from '@/features/auth/auth-header';
import { GoogleButton } from '@/features/auth/google-button';
import { StrengthMeter } from '@/features/auth/strength-meter';
import i18n from '@/i18n';
import { useColors } from '@/theme/hooks';

const schema = signUpSchema.extend({
  full_name: z.string().trim().min(1, i18n.t('validation.nameRequired')).max(120),
  email: z.email(i18n.t('validation.email')),
  password: z.string().min(8, i18n.t('validation.passwordMin')).max(72),
  consent: z.literal(true, { error: i18n.t('validation.consent') }),
});
type Values = z.input<typeof schema>;

export default function SignUp() {
  const { t } = useTranslation();
  const c = useColors();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { full_name: '', email: '', password: '', consent: false as unknown as true },
  });
  const password = useWatch({ control, name: 'password' });

  const submit = handleSubmit(async (v) => {
    setError(null);
    try {
      await signUp(v.full_name, v.email, v.password);
      setSentTo(v.email.trim());
    } catch (err) {
      setError(authErrorMessage(err));
    }
  });

  if (sentTo) {
    return (
      <Screen edges={['top', 'bottom']}>
        <EmptyState
          icon={<MailCheck color={c.accent} size={40} />}
          title={t('auth.checkEmailTitle')}
          body={t('auth.checkEmailBody', { email: sentTo })}
          actionLabel={t('auth.signIn')}
          onAction={() => router.replace({ pathname: '/sign-in', params: next ? { next } : {} })}
        />
      </Screen>
    );
  }

  return (
    <Screen scroll edges={['top', 'bottom']} className="pb-section">
      <TopBar />
      <View className="pt-2">
        <Logo size={160} />
      </View>
      <AuthHeader title={t('auth.signUpTitle')} body={t('auth.signUpBody')} />
      <View className="gap-4">
        <FormError message={error} />
        <FormInput
          control={control}
          name="full_name"
          label={t('auth.fullName')}
          autoComplete="name"
          textContentType="name"
        />
        <FormInput
          control={control}
          name="email"
          label={t('auth.email')}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
        />
        <View className="gap-2">
          <FormInput
            control={control}
            name="password"
            label={t('auth.password')}
            secure
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <StrengthMeter password={password} />
        </View>
        <Controller
          control={control}
          name="consent"
          render={({ field, fieldState }) => (
            <Checkbox
              checked={!!field.value}
              onChange={field.onChange}
              label={t('auth.consentA11y')}
              error={fieldState.error?.message}
            >
              <Text variant="secondary">
                {t('auth.consentPrefix')}{' '}
                <Text
                  variant="secondary"
                  tone="accent"
                  accessibilityRole="link"
                  className="font-semibold"
                  onPress={() => router.push('/legal/terms')}
                >
                  {t('legal.terms')}
                </Text>{' '}
                {t('auth.consentAnd')}{' '}
                <Text
                  variant="secondary"
                  tone="accent"
                  accessibilityRole="link"
                  className="font-semibold"
                  onPress={() => router.push('/legal/privacy')}
                >
                  {t('legal.privacy')}
                </Text>
                .
              </Text>
            </Checkbox>
          )}
        />
        <Text variant="caption" tone="muted">
          {t('auth.purpose')}
        </Text>
        <Button label={t('auth.signUp')} onPress={submit} loading={formState.isSubmitting} />
        <GoogleButton next={next} />
        <Button
          variant="ghost"
          label={t('auth.haveAccount')}
          onPress={() => router.replace({ pathname: '/sign-in', params: next ? { next } : {} })}
        />
      </View>
    </Screen>
  );
}
