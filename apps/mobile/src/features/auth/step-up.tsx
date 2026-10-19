import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { parseErrorCode } from '@mantapa/shared';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { getTotpFactor } from '@/features/profile/mfa';

import { authErrorMessage, hasPassword, reauthenticate } from './api';

const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);

/** "Confirm it's you": password (or Google) plus the TOTP code when 2FA is on. */
export function StepUpForm({
  usesPassword,
  needsCode,
  onDone,
  onCancel,
}: {
  usesPassword: boolean;
  needsCode: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = (!usesPassword || password.length > 0) && (!needsCode || code.length === 6);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await reauthenticate(usesPassword ? { password } : { google: true }, needsCode ? code : null);
      onDone();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="gap-4 pt-2">
      <Text variant="heading" accessibilityRole="header">
        {t('stepUp.title')}
      </Text>
      <Text tone="muted">{t('stepUp.body')}</Text>
      {usesPassword ? (
        <Input
          label={t('stepUp.password')}
          value={password}
          onChangeText={setPassword}
          secure
          autoComplete="current-password"
        />
      ) : null}
      {needsCode ? (
        <Input
          label={t('stepUp.code')}
          value={code}
          onChangeText={(v) => setCode(digits(v))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          maxLength={6}
        />
      ) : null}
      {error ? (
        <Text variant="secondary" tone="danger" accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      <View className="gap-2">
        <Button
          label={usesPassword ? t('stepUp.confirm') : t('stepUp.google')}
          loading={busy}
          disabled={!ready}
          onPress={() => void confirm()}
        />
        <Button variant="secondary" label={t('common.notNow')} onPress={onCancel} disabled={busy} />
      </View>
    </View>
  );
}

const STEP_UP = new Set(['RECENT_LOGIN_REQUIRED', 'MFA_REQUIRED']);

/**
 * Runs a change the server guards with step-up auth (UPI details). When it answers
 * RECENT_LOGIN_REQUIRED / MFA_REQUIRED, asks the user to confirm it's them and runs it once
 * more; cancelling rethrows the original error. Render `sheet` once in the screen.
 */
export function useStepUp() {
  const ref = useRef<BottomSheetModal>(null);
  const pending = useRef<{ resolve: () => void; reject: () => void } | null>(null);
  const [mode, setMode] = useState({ usesPassword: true, needsCode: false });

  const guard = async <T,>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      if (!STEP_UP.has(parseErrorCode(err))) throw err;
      const [usesPassword, factor] = await Promise.all([hasPassword(), getTotpFactor()]);
      setMode({ usesPassword, needsCode: !!factor });
      await new Promise<void>((resolve, reject) => {
        pending.current = { resolve, reject: () => reject(err) };
        ref.current?.present();
      });
      return fn();
    }
  };

  const settle = (ok: boolean) => {
    const p = pending.current;
    pending.current = null;
    if (ok) p?.resolve();
    else p?.reject();
  };

  const sheet = (
    <Sheet ref={ref} onDismiss={() => settle(false)}>
      <StepUpForm
        {...mode}
        onDone={() => {
          settle(true);
          ref.current?.dismiss();
        }}
        onCancel={() => ref.current?.dismiss()}
      />
    </Sheet>
  );
  return { guard, sheet };
}
