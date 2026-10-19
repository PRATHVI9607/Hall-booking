import Eye from 'lucide-react-native/icons/eye';
import EyeOff from 'lucide-react-native/icons/eye-off';
import { type Ref, useId, useState } from 'react';
import {
  Pressable,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { useColors } from '@/theme/hooks';

import { Text } from './text';

export type InputProps = Omit<TextInputProps, 'secureTextEntry'> & {
  label: string;
  error?: string;
  /** Password field with a show/hide toggle. */
  secure?: boolean;
  ref?: Ref<TextInputInstance>;
};

export function Input({ label, error, secure = false, ref, ...props }: InputProps) {
  const { t } = useTranslation();
  const c = useColors();
  const [hidden, setHidden] = useState(secure);
  const errorId = useId();
  return (
    <View className="gap-1">
      <Text variant="secondary" className="font-semibold">
        {label}
      </Text>
      <View
        className={`min-h-12 flex-row items-center rounded-input border bg-surface-2 ${error ? 'border-danger' : 'border-line'}`}
      >
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error}
          aria-describedby={error ? errorId : undefined}
          aria-invalid={!!error}
          secureTextEntry={hidden}
          placeholderTextColor={c['ink-muted']}
          maxFontSizeMultiplier={1.3}
          className="min-h-12 flex-1 px-4 font-sans text-body text-ink"
          {...props}
        />
        {secure && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(hidden ? 'common.showPassword' : 'common.hidePassword')}
            onPress={() => setHidden((h) => !h)}
            className="h-12 w-12 items-center justify-center"
          >
            {hidden ? (
              <Eye color={c['ink-muted']} size={20} />
            ) : (
              <EyeOff color={c['ink-muted']} size={20} />
            )}
          </Pressable>
        )}
      </View>
      {error ? (
        <Text nativeID={errorId} variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
