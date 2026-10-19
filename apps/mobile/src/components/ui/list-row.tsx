import type { LucideIcon } from 'lucide-react-native';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import { Pressable, View } from 'react-native';

import { useColors } from '@/theme/hooks';

import { Text } from './text';

type ListRowProps = {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  /** Secondary line under the label. */
  hint?: string;
  danger?: boolean;
};

/** Settings-style row: icon, label, chevron. 56dp tall. */
export function ListRow({ icon: Icon, label, onPress, hint, danger }: ListRowProps) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      onPress={onPress}
      className="min-h-14 flex-row items-center gap-3 border-b border-line py-2"
    >
      <Icon color={danger ? c.danger : c['ink-muted']} size={20} />
      <View className="flex-1">
        <Text tone={danger ? 'danger' : 'ink'}>{label}</Text>
        {hint ? (
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <ChevronRight color={c['ink-muted']} size={18} />
    </Pressable>
  );
}
