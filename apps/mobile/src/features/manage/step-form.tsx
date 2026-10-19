import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import Check from 'lucide-react-native/icons/check';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type DefaultValues, type FieldValues, useForm, type UseFormReturn } from 'react-hook-form';
import { Alert, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { z } from 'zod';

import { BottomBar } from '@/components/ui/bottom-bar';
import { Button } from '@/components/ui/button';
import { OfflineBanner } from '@/components/ui/offline-banner';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { errorMessage } from '@/lib/errors';
import { useColors } from '@/theme/hooks';

import { STEPS, type StepKey } from './checklist';

export type StepMode = 'wizard' | 'edit';
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const AUTOSAVE_MS = 1500;

/**
 * One wizard step / edit section as a react-hook-form + zod form. `autosave` (drafts only)
 * writes the step a moment after the last valid change, so nothing typed is lost (PRD §4.3).
 * Saves run one at a time, so the first save of a new hall can never insert twice.
 */
export function useStepForm<T extends FieldValues>({
  schema,
  values,
  save,
  autosave,
}: {
  schema: z.ZodType<T, T>;
  values: T;
  save: (data: T) => Promise<void>;
  autosave: boolean;
}) {
  const form = useForm<T>({
    resolver: zodResolver(schema),
    defaultValues: values as DefaultValues<T>,
    mode: 'onTouched',
  });
  const [status, setStatus] = useState<SaveStatus>('idle');
  // What the database holds for this step, to know whether there is anything to save.
  const saved = useRef(JSON.stringify(values));
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  const persist = (data: T) => {
    const run = queue.current.then(() => saveRef.current(data));
    queue.current = run.catch(() => undefined);
    return run;
  };

  /** Saves the current values if they are valid and changed. Returns false if invalid. */
  const flush = async (): Promise<boolean> => {
    const snapshot = JSON.stringify(form.getValues());
    if (snapshot === saved.current) return true;
    const parsed = schema.safeParse(form.getValues());
    if (!parsed.success) return false;
    setStatus('saving');
    try {
      await persist(parsed.data);
      saved.current = snapshot;
      setStatus('saved');
      return true;
    } catch (err) {
      setStatus('error');
      toast.error(errorMessage(err));
      throw err;
    }
  };

  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });
  useEffect(() => {
    if (!autosave) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = form.subscribe({
      formState: { values: true },
      callback: () => {
        clearTimeout(timer);
        timer = setTimeout(() => void flushRef.current().catch(() => undefined), AUTOSAVE_MS);
      },
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [autosave, form]);

  /** Validated save from the primary button. */
  const commit = async (data: T) => {
    const snapshot = JSON.stringify(form.getValues());
    if (snapshot === saved.current) return;
    await persist(data);
    saved.current = snapshot;
  };
  const isDirty = () => JSON.stringify(form.getValues()) !== saved.current;

  return { form, status, commit, flush, isDirty };
}

type ShellProps<T extends FieldValues> = {
  step: StepKey;
  mode: StepMode;
  form: UseFormReturn<T>;
  status: SaveStatus;
  isDirty: () => boolean;
  /** Saves (validated) and moves on. */
  onSubmit: (data: T) => Promise<void>;
  flush: () => Promise<boolean>;
  primaryLabel?: string;
  /** Extra content above the primary button (e.g. the submit checklist). */
  footer?: ReactNode;
  children: ReactNode;
};

/** Top bar with progress, scrolling fields and the sticky primary action. */
export function StepShell<T extends FieldValues>({
  step,
  mode,
  form,
  status,
  isDirty,
  onSubmit,
  flush,
  primaryLabel,
  footer,
  children,
}: ShellProps<T>) {
  const { t } = useTranslation();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const index = STEPS.indexOf(step);

  const submit = form.handleSubmit(
    async (data) => {
      setBusy(true);
      try {
        await onSubmit(data);
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        setBusy(false);
      }
    },
    () => toast.error(t('wizard.fixErrors')),
  );

  const back = async () => {
    const leave = () => (router.canGoBack() ? router.back() : router.replace('/halls'));
    if (!isDirty()) return leave();
    const ok = await flush().catch(() => null);
    if (ok) return leave();
    Alert.alert(t('wizard.discardTitle'), t('wizard.discardBody'), [
      { text: t('wizard.keepEditing'), style: 'cancel' },
      { text: t('wizard.discard'), style: 'destructive', onPress: leave },
    ]);
  };

  return (
    <View className="flex-1 bg-bg">
      <View style={{ paddingTop: insets.top }} className="px-gutter">
        <OfflineBanner />
        <TopBar
          title={t(`wizard.step.${step}`)}
          subtitle={
            mode === 'wizard'
              ? t('wizard.progress', { step: index + 1, total: STEPS.length })
              : undefined
          }
          onBack={() => void back()}
          right={<SaveIndicator status={status} />}
        />
        {mode === 'wizard' ? (
          <View
            className="h-1 overflow-hidden rounded-full bg-surface-2"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <View
              className="h-1 rounded-full bg-accent"
              style={{ width: `${((index + 1) / STEPS.length) * 100}%` }}
            />
          </View>
        ) : null}
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-4 px-gutter pb-section pt-4"
        >
          {children}
        </ScrollView>
        <BottomBar>
          <View className="gap-2">
            {footer}
            <Button
              label={
                primaryLabel ?? t(mode === 'wizard' ? 'wizard.saveContinue' : 'wizard.saveChanges')
              }
              loading={busy}
              onPress={() => void submit()}
              icon={mode === 'edit' ? <Check color={c['accent-ink']} size={18} /> : undefined}
            />
          </View>
        </BottomBar>
      </KeyboardAvoidingView>
    </View>
  );
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  const { t } = useTranslation();
  if (status === 'idle') return null;
  return (
    <Text
      variant="caption"
      tone={status === 'error' ? 'danger' : 'muted'}
      accessibilityLiveRegion="polite"
    >
      {t(`wizard.autosave.${status}`)}
    </Text>
  );
}
