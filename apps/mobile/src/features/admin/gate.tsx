import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import ShieldOff from 'lucide-react-native/icons/shield-off';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { authErrorMessage, verifyTotp } from '@/features/auth/api';
import { getTotpFactor } from '@/features/profile/mfa';
import { useAuthStore } from '@/stores/auth';
import { useColors } from '@/theme/hooks';

/** Admin tools need an admin profile and a TOTP-verified (aal2) session (PRD §3, §14.1). */
export function useAdminAccess(): 'none' | 'step_up' | 'ok' {
  const isAdmin = useAuthStore((s) => !!s.profile?.is_admin);
  const aal = useAuthStore((s) => s.aal);
  if (!isAdmin) return 'none';
  return aal === 'aal2' ? 'ok' : 'step_up';
}

/** Asks for the authenticator code to raise this session to aal2, and says why. */
export function StepUp() {
  const { t } = useTranslation();
  const c = useColors();
  const factor = useQuery({ queryKey: ['mfa-factor'], queryFn: getTotpFactor });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verify = async (value = code) => {
    if (!/^\d{6}$/.test(value)) return setError(t('auth.mfaInvalid'));
    setBusy(true);
    setError(null);
    try {
      // The auth listener picks up the new aal2 session and the gate opens.
      await verifyTotp(value);
      toast(t('admin.verified'));
    } catch (err) {
      setError(authErrorMessage(err));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="gap-4 pt-2">
      <View className="items-center gap-3 py-4">
        <ShieldCheck color={c.accent} size={40} />
        <Text variant="heading" accessibilityRole="header" className="text-center">
          {t('admin.stepUpTitle')}
        </Text>
        <Text tone="muted" className="text-center">
          {t('admin.stepUpWhy')}
        </Text>
      </View>
      {factor.isPending ? (
        <Skeleton className="h-28 w-full" />
      ) : factor.data ? (
        <Card className="gap-3">
          <Input
            label={t('auth.mfaCode')}
            value={code}
            onChangeText={(v) => {
              const digits = v.replace(/\D/g, '').slice(0, 6);
              setCode(digits);
              if (digits.length === 6) void verify(digits);
            }}
            error={error ?? undefined}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={6}
            className="min-h-12 flex-1 px-4 font-sans text-title tracking-[8px] text-ink"
          />
          <Button label={t('auth.verify')} loading={busy} onPress={() => void verify()} />
        </Card>
      ) : (
        <Card className="gap-3">
          <Text>{factor.isError ? authErrorMessage(factor.error) : t('admin.needsTotp')}</Text>
          <Button
            label={factor.isError ? t('common.retry') : t('admin.setUpTotp')}
            onPress={() =>
              factor.isError ? void factor.refetch() : router.push('/account/security')
            }
          />
        </Card>
      )}
    </View>
  );
}

/** Renders `children` only for an admin with an aal2 session; otherwise explains or steps up. */
export function AdminGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const c = useColors();
  const access = useAdminAccess();
  if (access === 'none') {
    return (
      <EmptyState
        icon={<ShieldOff color={c['ink-muted']} size={40} />}
        title={t('admin.onlyTitle')}
        body={t('admin.onlyBody')}
      />
    );
  }
  if (access === 'step_up') return <StepUp />;
  return <>{children}</>;
}
