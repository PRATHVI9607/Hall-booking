import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormInput } from '@/components/ui/form-input';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { authErrorMessage, changePassword } from '@/features/auth/api';
import { FormError } from '@/features/auth/auth-header';
import { ChangePinSection } from '@/features/manager-lock/gate';
import { StrengthMeter } from '@/features/auth/strength-meter';
import {
  confirmTotpEnroll,
  disableTotp,
  getTotpFactor,
  startTotpEnroll,
} from '@/features/profile/mfa';
import i18n from '@/i18n';

const schema = z.object({
  current: z.string().min(1, i18n.t('validation.passwordMin')).max(72),
  password: z.string().min(8, i18n.t('validation.passwordMin')).max(72),
  code: z.string(),
});
const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);

/**
 * Change password with re-authentication (Supabase `secure_password_change`): the current
 * password signs in again on this device, plus the TOTP code when 2FA is on.
 */
export function PasswordForm() {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const factor = useQuery({ queryKey: ['mfa-factor'], queryFn: getTotpFactor });
  const { control, handleSubmit, formState, reset } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { current: '', password: '', code: '' },
  });
  const password = useWatch({ control, name: 'password' });
  const submit = handleSubmit(async ({ current, password, code }) => {
    setError(null);
    try {
      await changePassword(current, password, factor.data ? code : null);
      reset();
      toast(t('security.passwordChanged'));
    } catch (err) {
      setError(authErrorMessage(err));
    }
  });
  return (
    <View className="gap-3">
      <FormError message={error} />
      <FormInput
        control={control}
        name="current"
        label={t('security.currentPassword')}
        secure
        autoComplete="current-password"
      />
      <FormInput
        control={control}
        name="password"
        label={t('auth.newPassword')}
        secure
        autoComplete="new-password"
      />
      <StrengthMeter password={password} />
      {factor.data ? (
        <FormInput
          control={control}
          name="code"
          label={t('stepUp.code')}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          maxLength={6}
        />
      ) : null}
      <Button
        variant="secondary"
        label={t('security.changePassword')}
        onPress={() => void submit()}
        loading={formState.isSubmitting}
      />
    </View>
  );
}

function TwoFactor() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const factor = useQuery({ queryKey: ['mfa-factor'], queryFn: getTotpFactor });
  const [enroll, setEnroll] = useState<{ factorId: string; svg: string; secret: string } | null>(
    null,
  );
  const [disabling, setDisabling] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const done = (msg: string) => {
    setEnroll(null);
    setDisabling(false);
    setCode('');
    toast(msg);
    void qc.invalidateQueries({ queryKey: ['mfa-factor'] });
  };

  if (factor.isPending) return <Skeleton className="h-24 w-full" />;
  const on = !!factor.data;

  return (
    <Card className="gap-3">
      <Text variant="secondary" tone="muted">
        {on ? t('security.twoFactorOn') : t('security.twoFactorOff')}
      </Text>
      <FormError message={error} />
      {enroll ? (
        <>
          <Text variant="secondary">{t('security.scan')}</Text>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={t('security.qrLabel')}
            className="items-center self-center rounded-input bg-white p-3"
          >
            <SvgXml xml={enroll.svg} width={180} height={180} />
          </View>
          <Text variant="caption" tone="muted">
            {t('security.secret')}
          </Text>
          <Text selectable className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>
            {enroll.secret.replace(/(.{4})/g, '$1 ').trim()}
          </Text>
          <Input
            label={t('security.confirmCode')}
            value={code}
            onChangeText={(v) => setCode(digits(v))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={6}
          />
          <Button
            label={t('security.confirm')}
            loading={busy}
            disabled={code.length !== 6}
            onPress={() =>
              void run(async () => {
                await confirmTotpEnroll(enroll.factorId, code);
                done(t('security.enabled'));
              })
            }
          />
        </>
      ) : disabling && factor.data ? (
        <>
          <Text variant="secondary">{t('security.disableBody')}</Text>
          <Input
            label={t('auth.mfaCode')}
            value={code}
            onChangeText={(v) => setCode(digits(v))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={6}
          />
          <Button
            variant="danger"
            label={t('security.disable')}
            loading={busy}
            disabled={code.length !== 6}
            onPress={() =>
              void run(async () => {
                await disableTotp(factor.data!.id, code);
                done(t('security.disabled'));
              })
            }
          />
        </>
      ) : on ? (
        <Button
          variant="secondary"
          label={t('security.disable')}
          onPress={() => setDisabling(true)}
        />
      ) : (
        <Button
          label={t('security.enable')}
          loading={busy}
          onPress={() => void run(async () => setEnroll(await startTotpEnroll()))}
        />
      )}
    </Card>
  );
}

export default function Security() {
  const { t } = useTranslation();
  return (
    <Screen scroll className="gap-2 pb-section">
      <TopBar title={t('security.title')} />
      <SectionHeader title={t('security.passwordTitle')} />
      <PasswordForm />
      <SectionHeader title={t('security.twoFactorTitle')} />
      <TwoFactor />
      <SectionHeader title={t('pin.change')} />
      <ChangePinSection />
    </Screen>
  );
}
