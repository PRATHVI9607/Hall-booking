import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { toast } from '@/components/ui/toast';
import { FACILITIES, facilityLabel } from '@/features/halls/facilities';

import { updateHall } from '../api';
import { CheckboxField, ChoiceField, FieldGroup, MoneyField, MultiChoiceField } from '../fields';
import {
  FOOD_MODES,
  facilitiesPatch,
  facilitiesSchema,
  facilitiesValues,
  type FacilitiesValues,
} from '../schemas';
import { StepShell, useStepForm } from '../step-form';
import { autosaves, type StepProps, useHallSaved } from './shared';

/** Step 4: facility toggles and food (PRD §4.3). */
export function FacilitiesStep({ hall, mode, onDone }: StepProps) {
  const { t } = useTranslation();
  const saved = useHallSaved();
  const { form, status, commit, flush, isDirty } = useStepForm({
    schema: facilitiesSchema,
    values: facilitiesValues(hall),
    save: async (v: FacilitiesValues) => {
      await updateHall(hall.id, facilitiesPatch(v));
      await saved(hall.id);
    },
    autosave: autosaves(hall),
  });
  const { control } = form;

  return (
    <StepShell
      step="facilities"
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
      <MultiChoiceField
        control={control}
        name="facilities"
        label={t('wizard.facilities.title')}
        options={Object.keys(FACILITIES).map((code) => ({
          value: code,
          label: facilityLabel(code),
        }))}
      />
      <ChoiceField
        control={control}
        name="food_mode"
        label={t('wizard.facilities.food')}
        allowNone
        options={FOOD_MODES.map((m) => ({ value: m, label: t(`food.${m}`) }))}
      />
      <FieldGroup label={t('wizard.facilities.menu')} hint={t('wizard.facilities.menuHint')}>
        <View className="flex-row gap-3">
          <View className="flex-1">
            <MoneyField
              control={control}
              name="menu_from"
              label={t('wizard.facilities.menuFrom')}
            />
          </View>
          <View className="flex-1">
            <MoneyField control={control} name="menu_to" label={t('wizard.facilities.menuTo')} />
          </View>
        </View>
      </FieldGroup>
      <View>
        <CheckboxField control={control} name="kitchen" label={t('food.kitchen')} />
        <CheckboxField control={control} name="water" label={t('food.water')} />
      </View>
    </StepShell>
  );
}
