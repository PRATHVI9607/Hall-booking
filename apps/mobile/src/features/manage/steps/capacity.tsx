import { useFieldArray } from 'react-hook-form';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Chip } from '@/components/ui/chip';
import { toast } from '@/components/ui/toast';

import { updateHall } from '../api';
import { FieldGroup, NumberField } from '../fields';
import {
  capacityPatch,
  capacitySchema,
  capacityValues,
  type CapacityValues,
  LAYOUT_TYPES,
} from '../schemas';
import { StepShell, useStepForm } from '../step-form';
import { autosaves, type StepProps, useHallSaved } from './shared';

/** Step 3: guest range and seating layouts with a capacity each. */
export function CapacityStep({ hall, mode, onDone }: StepProps) {
  const { t } = useTranslation();
  const saved = useHallSaved();
  const { form, status, commit, flush, isDirty } = useStepForm({
    schema: capacitySchema,
    values: capacityValues(hall),
    save: async (v: CapacityValues) => {
      await updateHall(hall.id, capacityPatch(v));
      await saved(hall.id);
    },
    autosave: autosaves(hall),
  });
  const { control } = form;
  const layouts = useFieldArray({ control, name: 'layouts' });

  return (
    <StepShell
      step="capacity"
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
      <View className="flex-row gap-3">
        <View className="flex-1">
          <NumberField
            control={control}
            name="min_guests"
            label={t('wizard.capacity.min')}
            placeholder={t('wizard.optional')}
          />
        </View>
        <View className="flex-1">
          <NumberField control={control} name="max_guests" label={t('wizard.capacity.max')} />
        </View>
      </View>
      <FieldGroup label={t('wizard.capacity.layouts')} hint={t('wizard.capacity.layoutsHint')}>
        <View className="flex-row flex-wrap gap-2">
          {LAYOUT_TYPES.map((type) => {
            const index = layouts.fields.findIndex((f) => f.type === type);
            return (
              <Chip
                key={type}
                label={t(`layout.${type}`)}
                selected={index >= 0}
                onPress={() =>
                  index >= 0 ? layouts.remove(index) : layouts.append({ type, capacity: '' })
                }
              />
            );
          })}
        </View>
      </FieldGroup>
      {layouts.fields.map((field, i) => (
        <NumberField
          key={field.id}
          control={control}
          name={`layouts.${i}.capacity`}
          label={t('wizard.capacity.layoutCapacity', { layout: t(`layout.${field.type}`) })}
        />
      ))}
    </StepShell>
  );
}
