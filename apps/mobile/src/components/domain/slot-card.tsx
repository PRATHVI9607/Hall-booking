import type { LucideIcon } from 'lucide-react-native';
import Ban from 'lucide-react-native/icons/ban';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import Clock from 'lucide-react-native/icons/clock';
import Hourglass from 'lucide-react-native/icons/hourglass';
import Lock from 'lucide-react-native/icons/lock';
import { memo } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import type { SessionStatus } from '@/features/halls/types';
import { useColors } from '@/theme/hooks';

const ICON: Record<Exclude<SessionStatus, 'available'>, LucideIcon> = {
  held: Hourglass,
  pending: Clock,
  booked: Lock,
  closed: Ban,
  past: Ban,
};

type SlotCardProps = {
  label: string;
  /** "6:00 pm – 11:00 pm" */
  timeRange: string;
  /** "₹25,000" */
  price: string;
  status: SessionStatus;
  selected: boolean;
  onPress: () => void;
};

/** One session slot. Only available slots are tappable (PRD §4.2). */
export const SlotCard = memo(function SlotCard({
  label,
  timeRange,
  price,
  status,
  selected,
  onPress,
}: SlotCardProps) {
  const { t } = useTranslation();
  const c = useColors();
  const available = status === 'available';
  const statusLabel = t(`slot.status.${status}`);
  const Icon = available ? null : ICON[status];
  return (
    <PressableScale
      accessibilityRole="radio"
      accessibilityLabel={`${label}, ${timeRange}, ${price}, ${statusLabel}`}
      accessibilityState={{ checked: selected, disabled: !available }}
      disabled={!available}
      onPress={onPress}
      className={`min-h-16 flex-row items-center gap-3 rounded-card border p-4 ${selected ? 'border-2 border-accent bg-accent/10' : available ? 'border-line bg-surface' : 'border-line bg-surface-2'}`}
    >
      <View className="flex-1 gap-0.5">
        <Text className="font-semibold" tone={available ? 'ink' : 'muted'}>
          {label}
        </Text>
        <Text variant="secondary" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
          {timeRange}
        </Text>
      </View>
      {available ? (
        <View className="flex-row items-center gap-2">
          <Text className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>
            {price}
          </Text>
          {selected ? <CircleCheck color={c.accent} size={22} /> : null}
        </View>
      ) : (
        <View className="flex-row items-center gap-1">
          {Icon ? <Icon color={c['ink-muted']} size={14} /> : null}
          <Text variant="caption" tone="muted" className="font-semibold">
            {statusLabel}
          </Text>
        </View>
      )}
    </PressableScale>
  );
});
