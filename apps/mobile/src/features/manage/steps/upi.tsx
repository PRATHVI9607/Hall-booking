import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import QrCode from 'lucide-react-native/icons/qr-code';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { FormInput } from '@/components/ui/form-input';
import { SectionHeader } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { useStepUp } from '@/features/auth/step-up';
import { uploadQr } from '@/features/payments/api';
import { useSignedUrl } from '@/features/payments/hooks';
import { errorMessage } from '@/lib/errors';
import { useColors } from '@/theme/hooks';

import { type HallPrivate, updateHall } from '../api';
import { NumberField } from '../fields';
import { manageKeys, useHallPrivate } from '../hooks';
import { upiPatch, upiSchema, upiValues, type UpiValues } from '../schemas';
import { StepShell, useStepForm } from '../step-form';
import { autosaves, type StepProps, useHallSaved } from './shared';

/** QR upload: compressed on the device, private bucket; saves immediately. */
function QrManager({
  hallId,
  path,
  guard,
}: {
  hallId: string;
  path: string | null;
  guard: ReturnType<typeof useStepUp>['guard'];
}) {
  const { t } = useTranslation();
  const c = useColors();
  const qc = useQueryClient();
  const qr = useSignedUrl('payment-qr', path);
  const [busy, setBusy] = useState(false);

  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      exif: false,
    });
    if (res.canceled || !res.assets[0]) return;
    setBusy(true);
    try {
      const { uri, width, height } = res.assets[0];
      // Live halls: the server wants a fresh sign-in (+ TOTP) before the QR changes.
      await guard(() => uploadQr(hallId, { uri, width, height }, path));
      toast(t('wizard.upi.qrSaved'));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      await qc.invalidateQueries({ queryKey: manageKeys.hallPrivate(hallId) });
      setBusy(false);
    }
  };

  return (
    <View className="gap-3">
      <Text variant="secondary" tone="muted">
        {t('wizard.upi.qrHint')}
      </Text>
      {path ? (
        <View className="items-center rounded-card border border-line bg-surface p-3">
          {qr.data ? (
            <Image
              source={{ uri: qr.data }}
              cachePolicy="memory"
              contentFit="contain"
              style={{ width: 200, height: 200 }}
              accessibilityLabel={t('wizard.upi.qrA11y')}
            />
          ) : (
            <Skeleton className="h-48 w-48" />
          )}
        </View>
      ) : null}
      <Button
        variant="secondary"
        label={t(path ? 'wizard.upi.qrChange' : 'wizard.upi.qrAdd')}
        icon={<QrCode color={c.ink} size={18} />}
        loading={busy}
        onPress={() => void pick()}
      />
    </View>
  );
}

/** Step 6: where customers pay the advance (UPI ID, payee, QR) and the payment timers. */
export function UpiStep(props: StepProps) {
  const priv = useHallPrivate(props.hall.id);
  if (!priv.data) {
    return (
      <View className="flex-1 gap-4 bg-bg px-gutter pt-section">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-48 w-full" />
      </View>
    );
  }
  return <UpiForm {...props} priv={priv.data} />;
}

function UpiForm({ hall, mode, onDone, priv }: StepProps & { priv: HallPrivate }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const saved = useHallSaved();
  const stepUp = useStepUp();
  const { form, status, commit, flush, isDirty } = useStepForm({
    schema: upiSchema,
    values: upiValues(hall, priv),
    save: async (v: UpiValues) => {
      // Live halls: changing where customers pay needs a fresh sign-in (+ TOTP), server-checked.
      await stepUp.guard(() => updateHall(hall.id, upiPatch(v)));
      await Promise.all([
        saved(hall.id),
        qc.invalidateQueries({ queryKey: manageKeys.hallPrivate(hall.id) }),
      ]);
    },
    autosave: autosaves(hall),
  });
  const { control } = form;

  return (
    <StepShell
      step="upi"
      mode={mode}
      form={form}
      status={status}
      isDirty={isDirty}
      flush={flush}
      onSubmit={async (v) => {
        await commit(v);
        toast(t(mode === 'wizard' ? 'wizard.draftSaved' : 'wizard.saved'));
        onDone(hall.id);
      }}
    >
      <Text variant="secondary" tone="muted">
        {t('wizard.upi.intro')}
      </Text>
      <FormInput
        control={control}
        name="upi_id"
        label={t('wizard.upi.upiId')}
        placeholder={t('wizard.upi.upiIdPlaceholder')}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        maxLength={320}
      />
      <FormInput
        control={control}
        name="upi_payee_name"
        label={t('wizard.upi.payee')}
        maxLength={100}
      />
      <Text variant="caption" tone="muted">
        {t('wizard.upi.payeeHint')}
      </Text>
      <SectionHeader title={t('wizard.upi.qrTitle')} />
      <QrManager hallId={hall.id} path={priv.upi_qr_path} guard={stepUp.guard} />
      <SectionHeader title={t('wizard.upi.timing')} />
      <NumberField
        control={control}
        name="hold_minutes"
        label={t('wizard.upi.holdMinutes')}
        maxLength={3}
      />
      <NumberField
        control={control}
        name="payment_window_hours"
        label={t('wizard.upi.windowHours')}
        maxLength={2}
      />
      <NumberField
        control={control}
        name="payment_review_hours"
        label={t('wizard.upi.reviewHours')}
        maxLength={2}
      />
      <Text variant="caption" tone="muted">
        {t('wizard.upi.reviewHint')}
      </Text>
      {stepUp.sheet}
    </StepShell>
  );
}
