import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronUp from 'lucide-react-native/icons/chevron-up';
import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { useColors } from '@/theme/hooks';

/** Hall page section (PRD §4.2: collapsible, fixed order). Open by default. */
export function Collapsible({ title, children }: { title: string; children: ReactNode }) {
  const c = useColors();
  const [open, setOpen] = useState(true);
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <View className="border-b border-line py-2">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        className="min-h-12 flex-row items-center justify-between"
      >
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        <Icon color={c['ink-muted']} size={20} />
      </Pressable>
      {open ? <View className="pb-3">{children}</View> : null}
    </View>
  );
}
