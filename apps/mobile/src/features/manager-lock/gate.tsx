import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { hasPassword } from '@/features/auth/api';
import { StepUpForm } from '@/features/auth/step-up';
import { getTotpFactor } from '@/features/profile/mfa';
import { useAuthStore } from '@/stores/auth';
import { useModeStore } from '@/stores/mode';

import { BACKGROUND_RELOCK_MS, hasPin, isValidPin, lockoutLeft, setPin, verifyPin } from './pin';

// Device-side privacy lock. Server RLS stays the real boundary.
type LockState = { unlocked: boolean; set: (unlocked: boolean) => void };
export const useManagerLock = create<LockState>()((set) => ({
  unlocked: false,
  set: (unlocked) => set({ unlocked }),
}));

const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);

/** New PIN + confirm. Used for first-time setup, forgot-PIN and change-PIN. */
export function NewPinForm({
  userId,
  onDone,
  onCancel,
}: {
  userId: string;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { t } = useTranslation();
  const [pin, setPinText] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!isValidPin(pin)) return setError(t('pin.invalid'));
    if (pin !== confirm) return setError(t('pin.mismatch'));
    await setPin(userId, pin);
    onDone();
  };
  return (
    <View className="gap-3">
      <Input
        label={t('pin.new')}
        value={pin}
        onChangeText={(v) => setPinText(digits(v))}
        secure
        keyboardType="number-pad"
        maxLength={6}
      />
      <Input
        label={t('pin.confirm')}
        value={confirm}
        onChangeText={(v) => setConfirm(digits(v))}
        secure
        keyboardType="number-pad"
        maxLength={6}
      />
      {error ? (
        <Text variant="secondary" tone="danger" accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      <Button label={t('pin.save')} onPress={() => void save()} />
      {onCancel ? (
        <Button variant="secondary" label={t('common.notNow')} onPress={onCancel} />
      ) : null}
    </View>
  );
}

/** Enter the PIN; shows tries left and the lockout countdown. */
export function EnterPinForm({
  userId,
  onOk,
  onForgot,
  label,
}: {
  userId: string;
  onOk: () => void;
  onForgot?: () => void;
  label?: string;
}) {
  const { t } = useTranslation();
  const [pin, setPinText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, Math.ceil((until - now) / 1000));

  useEffect(() => {
    void lockoutLeft(userId).then((ms) => ms && setUntil(Date.now() + ms));
  }, [userId]);
  useEffect(() => {
    if (until <= Date.now()) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);

  const submit = async () => {
    const r = await verifyPin(userId, pin);
    setPinText('');
    if (r.ok) return onOk();
    if (r.lockedForMs) {
      setNow(Date.now());
      setUntil(Date.now() + r.lockedForMs);
      setError(null);
    } else setError(t('pin.wrong', { count: r.triesLeft }));
  };

  return (
    <View className="gap-3">
      <Input
        label={label ?? t('pin.enter')}
        value={pin}
        onChangeText={(v) => setPinText(digits(v))}
        secure
        keyboardType="number-pad"
        maxLength={6}
        editable={left === 0}
      />
      {left > 0 ? (
        <Text variant="secondary" tone="danger" accessibilityLiveRegion="polite">
          {t('pin.locked', { seconds: left })}
        </Text>
      ) : error ? (
        <Text variant="secondary" tone="danger" accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      <Button
        label={t('pin.unlock')}
        disabled={left > 0 || !isValidPin(pin)}
        onPress={() => void submit()}
      />
      {onForgot ? <Button variant="ghost" label={t('pin.forgot')} onPress={onForgot} /> : null}
    </View>
  );
}

type View_ = 'loading' | 'enter' | 'create' | 'forgot';

function PinScreen({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const unlock = useManagerLock((s) => s.set);
  const [view, setView] = useState<View_>('loading');
  const [stepUp, setStepUp] = useState({ usesPassword: true, needsCode: false });

  useEffect(() => {
    void hasPin(userId).then((has) => setView(has ? 'enter' : 'create'));
  }, [userId]);

  const forgot = async () => {
    const [usesPassword, factor] = await Promise.all([hasPassword(), getTotpFactor()]);
    setStepUp({ usesPassword, needsCode: !!factor });
    setView('forgot');
  };
  const done = () => unlock(true);
  const toCustomer = () => useModeStore.getState().setMode('customer');

  return (
    <Screen className="gap-4 pt-8">
      <Text variant="title" accessibilityRole="header">
        {view === 'create' ? t('pin.setTitle') : t('pin.title')}
      </Text>
      {view === 'create' ? <Text tone="muted">{t('pin.setBody')}</Text> : null}
      {view === 'enter' ? (
        <EnterPinForm userId={userId} onOk={done} onForgot={() => void forgot()} />
      ) : null}
      {view === 'create' ? <NewPinForm userId={userId} onDone={done} /> : null}
      {view === 'forgot' ? (
        <StepUpForm
          {...stepUp}
          onDone={() => setView('create')}
          onCancel={() => setView('enter')}
        />
      ) : null}
      {view !== 'loading' ? (
        <Button variant="secondary" label={t('mode.toCustomer')} onPress={toCustomer} />
      ) : null}
    </Screen>
  );
}

/**
 * Covers the app with a PIN screen while in manager mode and locked. Overlay, not replacement,
 * so navigation state survives. Re-locks after >5 min in the background.
 */
export function ManagerPinGate({ children }: { children: ReactNode }) {
  const userId = useAuthStore((s) => s.user?.id);
  const isManager = useAuthStore((s) => !!s.profile?.is_manager);
  const mode = useModeStore((s) => s.mode);
  const unlocked = useManagerLock((s) => s.unlocked);
  const setUnlocked = useManagerLock((s) => s.set);
  const away = useRef<number | null>(null);
  const active = mode === 'manager' && isManager && !!userId;

  // Leaving manager mode (or signing out) locks it again.
  useEffect(() => {
    if (!active) setUnlocked(false);
  }, [active, setUnlocked]);

  const onState = useCallback(
    (state: string) => {
      if (state === 'background') away.current = Date.now();
      else if (state === 'active') {
        if (away.current && Date.now() - away.current > BACKGROUND_RELOCK_MS) setUnlocked(false);
        away.current = null;
      }
    },
    [setUnlocked],
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', onState);
    return () => sub.remove();
  }, [onState]);

  return (
    <View style={{ flex: 1 }}>
      {children}
      {active && !unlocked ? (
        <View style={StyleSheet.absoluteFill} className="bg-bg">
          <PinScreen userId={userId} />
        </View>
      ) : null}
    </View>
  );
}

/** Profile -> Security: current PIN, then a new one. */
export function ChangePinSection() {
  const { t } = useTranslation();
  const userId = useAuthStore((s) => s.user?.id);
  const isManager = useAuthStore((s) => !!s.profile?.is_manager);
  const [step, setStep] = useState<'idle' | 'verify' | 'new'>('idle');
  const [done, setDone] = useState(false);
  if (!userId || !isManager) return null;
  return (
    <View className="gap-3">
      <Text tone="muted">{t('pin.changeBody')}</Text>
      {step === 'idle' ? (
        <Button
          variant="secondary"
          label={t('pin.change')}
          onPress={() => {
            setDone(false);
            void hasPin(userId).then((has) => setStep(has ? 'verify' : 'new'));
          }}
        />
      ) : null}
      {step === 'verify' ? (
        <EnterPinForm userId={userId} label={t('pin.current')} onOk={() => setStep('new')} />
      ) : null}
      {step === 'new' ? (
        <NewPinForm
          userId={userId}
          onDone={() => {
            setStep('idle');
            setDone(true);
          }}
          onCancel={() => setStep('idle')}
        />
      ) : null}
      {done ? (
        <Text variant="secondary" tone="muted" accessibilityLiveRegion="polite">
          {t('pin.changed')}
        </Text>
      ) : null}
    </View>
  );
}
