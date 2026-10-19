import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import MailCheck from 'lucide-react-native/icons/mail-check';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { FormInput } from '@/components/ui/form-input';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { authErrorMessage, sendPasswordReset } from '@/features/auth/api';
import { AuthHeader, FormError } from '@/features/auth/auth-header';
import i18n from '@/i18n';
import { useColors } from '@/theme/hooks';

const schema = z.object({ email: z.email(i18n.t('validation.email')) });

export default function Forgot() {
  const { t } = useTranslation();
  const c = useColors();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
  });
  const submit = handleSubmit(async ({ email }) => {
    setError(null);
    try {
      await sendPasswordReset(email);
      setSentTo(email.trim());
    } catch (err) {
      setError(authErrorMessage(err));
    }
  });

  if (sentTo) {
    return (
      <Screen edges={['top', 'bottom']}>
        <TopBar />
        <EmptyState
          icon={<MailCheck color={c.accent} size={40} />}
          title={t('auth.checkEmailTitle')}
          body={t('auth.resetSent', { email: sentTo })}
          actionLabel={t('auth.backToSignIn')}
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  return (
    <Screen scroll edges={['top', 'bottom']} className="pb-section">
      <TopBar />
      <AuthHeader title={t('auth.forgot')} body={t('auth.forgotBody')} />
      <View className="gap-4">
        <FormError message={error} />
        <FormInput
          control={control}
          name="email"
          label={t('auth.email')}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          onSubmitEditing={() => void submit()}
        />
        <Button label={t('auth.sendLink')} onPress={submit} loading={formState.isSubmitting} />
      </View>
    </Screen>
  );
}
