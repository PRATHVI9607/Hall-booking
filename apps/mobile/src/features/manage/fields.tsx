import type { ReactNode } from 'react';
import { type Control, Controller, type FieldValues, type Path } from 'react-hook-form';
import { View } from 'react-native';

import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { FormInput } from '@/components/ui/form-input';
import type { InputProps } from '@/components/ui/input';
import { Text } from '@/components/ui/text';

type Bound<T extends FieldValues> = { control: Control<T>; name: Path<T> };

/** Label + chips; one value (or none when `allowNone`). */
export function ChoiceField<T extends FieldValues, V extends string | boolean>({
  control,
  name,
  label,
  options,
  allowNone = false,
}: Bound<T> & { label: string; options: { value: V; label: string }[]; allowNone?: boolean }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FieldGroup label={label} error={fieldState.error?.message}>
          <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
            {options.map((o) => (
              <Chip
                key={String(o.value)}
                label={o.label}
                selected={field.value === o.value}
                onPress={() =>
                  field.onChange(allowNone && field.value === o.value ? null : o.value)
                }
              />
            ))}
          </View>
        </FieldGroup>
      )}
    />
  );
}

/** Label + chips; any number of values. */
export function MultiChoiceField<T extends FieldValues, V extends string | number>({
  control,
  name,
  label,
  options,
}: Bound<T> & { label: string; options: { value: V; label: string }[] }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const value = (field.value ?? []) as V[];
        return (
          <FieldGroup label={label} error={fieldState.error?.message}>
            <View className="flex-row flex-wrap gap-2">
              {options.map((o) => {
                const on = value.includes(o.value);
                return (
                  <Chip
                    key={String(o.value)}
                    label={o.label}
                    selected={on}
                    onPress={() =>
                      field.onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])
                    }
                  />
                );
              })}
            </View>
          </FieldGroup>
        );
      }}
    />
  );
}

export function CheckboxField<T extends FieldValues>({
  control,
  name,
  label,
}: Bound<T> & { label: string }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Checkbox checked={!!field.value} onChange={field.onChange} label={label} />
      )}
    />
  );
}

/** Rupee amount input (decimal keypad). Values are rupees in the form, paise in the DB. */
export function MoneyField<T extends FieldValues>(
  props: Bound<T> & Omit<InputProps, 'value' | 'onChangeText' | 'error'>,
) {
  return <FormInput keyboardType="decimal-pad" placeholder="₹" maxLength={11} {...props} />;
}

export function NumberField<T extends FieldValues>(
  props: Bound<T> & Omit<InputProps, 'value' | 'onChangeText' | 'error'>,
) {
  return <FormInput keyboardType="number-pad" maxLength={7} {...props} />;
}

export function FieldGroup({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <View className="gap-2">
      <Text variant="secondary" className="font-semibold">
        {label}
      </Text>
      {hint ? (
        <Text variant="caption" tone="muted">
          {hint}
        </Text>
      ) : null}
      {children}
      {error ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
