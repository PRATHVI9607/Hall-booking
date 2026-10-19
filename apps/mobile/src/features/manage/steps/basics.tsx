import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { FormInput } from '@/components/ui/form-input';
import { toast } from '@/components/ui/toast';
import { useAuthStore } from '@/stores/auth';

import { createHallDraft, updateHall } from '../api';
import { ChoiceField, NumberField } from '../fields';
import { basicsPatch, basicsSchema, basicsValues, type BasicsValues } from '../schemas';
import { type StepMode, StepShell, useStepForm } from '../step-form';
import type { ManagedHall } from '../types';
import { autosaves, useHallSaved } from './shared';

const HALL_TYPES = [
  'Community hall',
  'Kalyana mantapa',
  'Banquet hall',
  'Convention centre',
  'Party hall',
  'Auditorium',
];

/** Step 1. Without `hall` the first save creates the draft row (PRD §4.3). */
export function BasicsStep({
  hall,
  mode,
  onDone,
}: {
  hall: ManagedHall | null;
  mode: StepMode;
  onDone: (hallId: string) => void;
}) {
  const { t } = useTranslation();
  const userId = useAuthStore((s) => s.user?.id);
  const saved = useHallSaved();
  const hallId = useRef(hall?.id ?? null);

  const save = async (v: BasicsValues) => {
    const patch = basicsPatch(v);
    if (hallId.current) {
      await updateHall(hallId.current, patch);
    } else {
      // The id stays in this mounted screen (the wizard pushes the next steps on top of it),
      // so later saves here update the same draft.
      hallId.current = await createHallDraft(userId!, patch);
    }
    await saved(hallId.current);
  };
  const { form, status, commit, flush, isDirty } = useStepForm({
    schema: basicsSchema,
    values: basicsValues(hall),
    save,
    autosave: autosaves(hall),
  });
  const { control } = form;

  return (
    <StepShell
      step="basics"
      mode={mode}
      form={form}
      status={status}
      isDirty={isDirty}
      flush={flush}
      onSubmit={async (v) => {
        await commit(v);
        toast(t(mode === 'wizard' ? 'wizard.draftSaved' : 'wizard.saved'));
        onDone(hallId.current!);
      }}
    >
      <FormInput
        control={control}
        name="name"
        label={t('wizard.basics.name')}
        placeholder={t('wizard.basics.namePlaceholder')}
        maxLength={120}
        autoCapitalize="words"
      />
      <ChoiceField
        control={control}
        name="hall_type"
        label={t('wizard.basics.type')}
        options={HALL_TYPES.map((x) => ({ value: x, label: x }))}
      />
      <FormInput
        control={control}
        name="description"
        label={t('wizard.basics.description')}
        placeholder={t('wizard.basics.descriptionPlaceholder')}
        multiline
        maxLength={4000}
        textAlignVertical="top"
        className="min-h-28 px-4 py-3 font-sans text-body text-ink"
      />
      <FormInput
        control={control}
        name="contact_phone"
        label={t('wizard.basics.phone')}
        placeholder="9845012345"
        keyboardType="phone-pad"
        autoComplete="tel"
        maxLength={16}
      />
      <NumberField
        control={control}
        name="max_guests"
        label={t('wizard.basics.maxGuests')}
        placeholder="300"
      />
    </StepShell>
  );
}
