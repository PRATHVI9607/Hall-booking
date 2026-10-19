import Plus from 'lucide-react-native/icons/plus';
import Trash from 'lucide-react-native/icons/trash';
import { useMemo, useRef } from 'react';
import { type Control, Controller, useFieldArray, useFormState, useWatch } from 'react-hook-form';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { CancellationTiers } from '@/components/domain/cancellation-tiers';
import { Button } from '@/components/ui/button';
import { FormInput } from '@/components/ui/form-input';
import { Input } from '@/components/ui/input';
import { SectionHeader } from '@/components/ui/section-header';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { useColors } from '@/theme/hooks';

import { saveSlotRules, updateHall } from '../api';
import { CheckboxField, ChoiceField, MoneyField, MultiChoiceField, NumberField } from '../fields';
import {
  newRule,
  normalizeClock,
  pricingPatch,
  pricingSchema,
  pricingValues,
  type PricingValues,
  tierProblem,
} from '../schemas';
import { StepShell, useStepForm } from '../step-form';
import { autosaves, type StepProps, useHallSaved } from './shared';

const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

function TimeField({
  control,
  name,
  label,
}: {
  control: Control<PricingValues>;
  name: `rules.${number}.start` | `rules.${number}.end`;
  label: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Input
          label={label}
          value={field.value}
          onChangeText={field.onChange}
          onBlur={() => {
            field.onChange(normalizeClock(field.value));
            field.onBlur();
          }}
          error={fieldState.error?.message}
          placeholder="18:00"
          keyboardType="numbers-and-punctuation"
          maxLength={5}
        />
      )}
    />
  );
}

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-12 w-12 items-center justify-center"
    >
      <Trash color={c.danger} size={20} />
    </Pressable>
  );
}

function RuleCard({
  control,
  index,
  onRemove,
}: {
  control: Control<PricingValues>;
  index: number;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const kind = useWatch({ control, name: `rules.${index}.kind` });
  const session = kind === 'session';
  return (
    <View className="gap-3 rounded-card border border-line bg-surface p-4">
      <View className="flex-row items-center justify-between">
        <Text variant="heading">
          {t(session ? 'wizard.pricing.session' : 'wizard.pricing.hourly')}
        </Text>
        <RemoveButton label={t('wizard.pricing.removeRule')} onPress={onRemove} />
      </View>
      <FormInput
        control={control}
        name={`rules.${index}.label`}
        label={t(session ? 'wizard.pricing.label' : 'wizard.pricing.labelOptional')}
        placeholder={t('wizard.pricing.labelPlaceholder')}
        maxLength={40}
      />
      <MultiChoiceField
        control={control}
        name={`rules.${index}.weekdays`}
        label={t('wizard.pricing.days')}
        options={WEEKDAYS.map((d, i) => ({ value: i + 1, label: t(`weekday.${d}`) }))}
      />
      <View className="flex-row gap-3">
        <View className="flex-1">
          <TimeField
            control={control}
            name={`rules.${index}.start`}
            label={t(session ? 'wizard.pricing.start' : 'wizard.pricing.opens')}
          />
        </View>
        <View className="flex-1">
          <TimeField
            control={control}
            name={`rules.${index}.end`}
            label={t(session ? 'wizard.pricing.end' : 'wizard.pricing.closes')}
          />
        </View>
      </View>
      <Text variant="caption" tone="muted">
        {t('wizard.pricing.timeHint')}
      </Text>
      {session ? (
        <MoneyField
          control={control}
          name={`rules.${index}.price`}
          label={t('wizard.pricing.price')}
        />
      ) : (
        <>
          <MoneyField
            control={control}
            name={`rules.${index}.price_per_hour`}
            label={t('wizard.pricing.pricePerHour')}
          />
          <View className="flex-row gap-3">
            <View className="flex-1">
              <NumberField
                control={control}
                name={`rules.${index}.min_hours`}
                label={t('wizard.pricing.minHours')}
                maxLength={2}
              />
            </View>
            <View className="flex-1">
              <MoneyField
                control={control}
                name={`rules.${index}.day_cap`}
                label={t('wizard.pricing.dayCap')}
                placeholder={t('wizard.optional')}
              />
            </View>
          </View>
          <ChoiceField
            control={control}
            name={`rules.${index}.step_minutes`}
            label={t('wizard.pricing.step')}
            options={[
              { value: '30', label: t('wizard.pricing.step30') },
              { value: '60', label: t('wizard.pricing.step60') },
            ]}
          />
        </>
      )}
      <NumberField
        control={control}
        name={`rules.${index}.guest_cap`}
        label={t('wizard.pricing.guestCap')}
        placeholder={t('wizard.optional')}
      />
    </View>
  );
}

function ArrayError({
  control,
  name,
}: {
  control: Control<PricingValues>;
  name: 'rules' | 'tiers';
}) {
  const { errors } = useFormState({ control, name });
  const e = errors[name] as { message?: string; root?: { message?: string } } | undefined;
  const message = e?.message ?? e?.root?.message;
  return message ? (
    <Text variant="secondary" tone="danger" accessibilityLiveRegion="polite">
      {message}
    </Text>
  ) : null;
}

function TiersPreview({ control }: { control: Control<PricingValues> }) {
  const { t } = useTranslation();
  const tiers = useWatch({ control, name: 'tiers' });
  const preview = useMemo(() => {
    const valid = tiers.every((x) => /^\d+$/.test(x.hours) && /^\d+$/.test(x.pct));
    if (!valid || tierProblem(tiers)) return null;
    return tiers.map((x) => ({ min_hours_before: Number(x.hours), refund_pct: Number(x.pct) }));
  }, [tiers]);
  if (!preview) return null;
  return (
    <View className="gap-2">
      <Text variant="secondary" className="font-semibold">
        {t('wizard.pricing.customersSee')}
      </Text>
      <CancellationTiers tiers={preview} />
    </View>
  );
}

/** Step 5: slot rules (sessions / hourly per weekday) and every price and policy setting. */
export function PricingStep({ hall, mode, onDone }: StepProps) {
  const { t } = useTranslation();
  const c = useColors();
  const saved = useHallSaved();
  // Rule ids that exist in the database, including ones inserted since this form opened.
  const known = useRef(new Set(hall.slot_rules.map((r) => r.id)));
  const { form, status, commit, flush, isDirty } = useStepForm({
    schema: pricingSchema,
    values: pricingValues(hall),
    save: async (v: PricingValues) => {
      await updateHall(hall.id, pricingPatch(v));
      const ids = await saveSlotRules(hall.id, v.rules, [...known.current]);
      known.current = new Set(ids);
      // New rows get their id back into the form, so the next save updates instead of inserting.
      ids.forEach((id, i) => {
        if (!v.rules[i]!.id) form.setValue(`rules.${i}.id`, id);
      });
      await saved(hall.id);
    },
    autosave: autosaves(hall),
  });
  const { control } = form;
  const rules = useFieldArray({ control, name: 'rules', keyName: 'key' });
  const extras = useFieldArray({ control, name: 'extras', keyName: 'key' });
  const tiers = useFieldArray({ control, name: 'tiers', keyName: 'key' });
  const advanceType = useWatch({ control, name: 'advance_type' });

  return (
    <StepShell
      step="pricing"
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
      <SectionHeader title={t('wizard.pricing.slots')} />
      <Text variant="secondary" tone="muted">
        {t('wizard.pricing.slotsHint')}
      </Text>
      {rules.fields.map((field, i) => (
        <RuleCard key={field.key} control={control} index={i} onRemove={() => rules.remove(i)} />
      ))}
      <ArrayError control={control} name="rules" />
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button
            variant="secondary"
            label={t('wizard.pricing.addSession')}
            icon={<Plus color={c.ink} size={18} />}
            onPress={() => rules.append(newRule('session'))}
          />
        </View>
        <View className="flex-1">
          <Button
            variant="secondary"
            label={t('wizard.pricing.addHourly')}
            icon={<Plus color={c.ink} size={18} />}
            onPress={() => rules.append(newRule('hourly'))}
          />
        </View>
      </View>

      <SectionHeader title={t('wizard.pricing.booking')} />
      <ChoiceField
        control={control}
        name="requires_approval"
        label={t('wizard.pricing.mode')}
        options={[
          { value: false, label: t('wizard.pricing.instant') },
          { value: true, label: t('wizard.pricing.approval') },
        ]}
      />
      <Text variant="caption" tone="muted">
        {t('wizard.pricing.modeHint')}
      </Text>
      <NumberField
        control={control}
        name="buffer_minutes"
        label={t('wizard.pricing.buffer')}
        maxLength={4}
      />
      <View className="flex-row gap-3">
        <View className="flex-1">
          <NumberField
            control={control}
            name="min_lead_hours"
            label={t('wizard.pricing.lead')}
            maxLength={4}
          />
        </View>
        <View className="flex-1">
          <NumberField
            control={control}
            name="max_advance_days"
            label={t('wizard.pricing.window')}
            maxLength={3}
          />
        </View>
      </View>

      <SectionHeader title={t('wizard.pricing.payment')} />
      <ChoiceField
        control={control}
        name="advance_type"
        label={t('wizard.pricing.advance')}
        options={[
          { value: 'percent', label: t('wizard.pricing.advancePercent') },
          { value: 'fixed', label: t('wizard.pricing.advanceFixed') },
        ]}
      />
      {advanceType === 'percent' ? (
        <NumberField
          control={control}
          name="advance_value"
          label={t('wizard.pricing.advancePercentLabel')}
          maxLength={3}
        />
      ) : (
        <MoneyField
          control={control}
          name="advance_value"
          label={t('wizard.pricing.advanceFixedLabel')}
        />
      )}
      <MoneyField control={control} name="deposit" label={t('wizard.pricing.deposit')} />
      <FormInput
        control={control}
        name="tax_percent"
        label={t('wizard.pricing.tax')}
        keyboardType="decimal-pad"
        maxLength={6}
      />
      <Text variant="caption" tone="muted">
        {t('wizard.pricing.taxHint')}
      </Text>

      <SectionHeader title={t('wizard.pricing.extras')} />
      <Text variant="secondary" tone="muted">
        {t('wizard.pricing.extrasHint')}
      </Text>
      {extras.fields.map((field, i) => (
        <View key={field.key} className="gap-2 rounded-card border border-line bg-surface p-4">
          <View className="flex-row items-end gap-2">
            <View className="flex-1">
              <FormInput
                control={control}
                name={`extras.${i}.label`}
                label={t('wizard.pricing.extraLabel')}
                placeholder={t('wizard.pricing.extraPlaceholder')}
                maxLength={60}
              />
            </View>
            <RemoveButton
              label={t('wizard.pricing.removeExtra')}
              onPress={() => extras.remove(i)}
            />
          </View>
          <MoneyField
            control={control}
            name={`extras.${i}.amount`}
            label={t('wizard.pricing.extraAmount')}
          />
          <CheckboxField
            control={control}
            name={`extras.${i}.mandatory`}
            label={t('wizard.pricing.extraMandatory')}
          />
        </View>
      ))}
      <Button
        variant="secondary"
        label={t('wizard.pricing.addExtra')}
        icon={<Plus color={c.ink} size={18} />}
        onPress={() => extras.append({ code: '', label: '', amount: '', mandatory: false })}
      />

      <SectionHeader title={t('wizard.pricing.cancellation')} />
      <Text variant="secondary" tone="muted">
        {t('wizard.pricing.cancellationHint')}
      </Text>
      {tiers.fields.map((field, i) => (
        <View key={field.key} className="flex-row items-end gap-2">
          <View className="flex-1">
            <NumberField
              control={control}
              name={`tiers.${i}.hours`}
              label={t('wizard.pricing.tierHours')}
              maxLength={4}
            />
          </View>
          <View className="flex-1">
            <NumberField
              control={control}
              name={`tiers.${i}.pct`}
              label={t('wizard.pricing.tierPct')}
              maxLength={3}
            />
          </View>
          <RemoveButton label={t('wizard.pricing.removeTier')} onPress={() => tiers.remove(i)} />
        </View>
      ))}
      <ArrayError control={control} name="tiers" />
      <Button
        variant="secondary"
        label={t('wizard.pricing.addTier')}
        icon={<Plus color={c.ink} size={18} />}
        onPress={() => tiers.append({ hours: '', pct: '' })}
      />
      <TiersPreview control={control} />
    </StepShell>
  );
}
