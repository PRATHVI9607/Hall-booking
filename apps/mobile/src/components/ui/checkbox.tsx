import Check from 'lucide-react-native/icons/check';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useColors } from '@/theme/hooks';

import { Text } from './text';

type CheckboxProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Plain label; pass `children` instead for a label with links. */
  label: string;
  children?: ReactNode;
  error?: string;
};

/** Square checkbox row, 48dp tall. The whole row toggles. */
export function Checkbox({ checked, onChange, label, children, error }: CheckboxProps) {
  const c = useColors();
  return (
    <View className="gap-1">
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked }}
        accessibilityHint={error}
        onPress={() => onChange(!checked)}
        className="min-h-12 flex-row items-center gap-3"
      >
        <View
          className={`h-6 w-6 items-center justify-center rounded-badge border-2 ${checked ? 'border-accent bg-accent' : error ? 'border-danger' : 'border-ink-muted'}`}
        >
          {checked ? <Check color={c['accent-ink']} size={16} strokeWidth={3} /> : null}
        </View>
        <View className="flex-1">{children ?? <Text>{label}</Text>}</View>
      </Pressable>
      {error ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
