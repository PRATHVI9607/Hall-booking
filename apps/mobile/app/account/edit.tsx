import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { FormInput } from '@/components/ui/form-input';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { FormError } from '@/features/auth/auth-header';
import { useProfile, useUpdateProfile } from '@/features/profile/api';
import i18n from '@/i18n';
import { errorMessage } from '@/lib/errors';

const schema = z.object({
  full_name: z.string().trim().min(1, i18n.t('validation.nameRequired')).max(120),
  phone: z
    .string()
    .trim()
    .regex(/^((\+91)?[6-9]\d{9})?$/, i18n.t('validation.phone')),
});

export default function EditProfile() {
  const { t } = useTranslation();
  const profile = useProfile();
  const update = useUpdateProfile();
  const { control, handleSubmit, reset } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { full_name: '', phone: '' },
  });
  useEffect(() => {
    if (profile.data) reset({ full_name: profile.data.full_name, phone: profile.data.phone ?? '' });
  }, [profile.data, reset]);

  const save = handleSubmit((v) =>
    update.mutate(
      { full_name: v.full_name.trim(), phone: v.phone.trim() || null },
      {
        onSuccess: () => {
          toast(t('profile.saved'));
          router.back();
        },
      },
    ),
  );

  return (
    <Screen scroll className="gap-4 pb-section">
      <TopBar title={t('profile.edit')} />
      {profile.isPending ? (
        <Skeleton className="h-32 w-full" />
      ) : (
        <View className="gap-4">
          <FormError message={update.error ? errorMessage(update.error) : null} />
          <FormInput
            control={control}
            name="full_name"
            label={t('auth.fullName')}
            autoComplete="name"
          />
          <FormInput
            control={control}
            name="phone"
            label={t('profile.phone')}
            keyboardType="phone-pad"
            autoComplete="tel"
          />
          <Button
            label={t('profile.save')}
            onPress={() => void save()}
            loading={update.isPending}
          />
        </View>
      )}
    </Screen>
  );
}
