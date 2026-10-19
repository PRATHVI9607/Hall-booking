import { type Control, Controller, type FieldValues, type Path } from 'react-hook-form';

import { Input, type InputProps } from './input';

type FormInputProps<T extends FieldValues> = Omit<
  InputProps,
  'value' | 'onChangeText' | 'error'
> & {
  control: Control<T>;
  name: Path<T>;
};

/** Input bound to react-hook-form; shows the field's zod error. */
export function FormInput<T extends FieldValues>({ control, name, ...props }: FormInputProps<T>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Input
          testID={`input-${name}`}
          {...props}
          value={field.value == null ? '' : String(field.value)}
          onChangeText={field.onChange}
          onBlur={field.onBlur}
          error={fieldState.error?.message}
        />
      )}
    />
  );
}
