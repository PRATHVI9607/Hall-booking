import { PressableScale } from './pressable-scale';
import { Text } from './text';

type ChipProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

/** Selectable filter/option chip. 40dp tall with hitSlop to a 48dp target. */
export function Chip({ label, selected, onPress }: ChipProps) {
  return (
    <PressableScale
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      hitSlop={4}
      onPress={onPress}
      className={`h-10 justify-center rounded-input border px-4 ${selected ? 'border-accent bg-accent' : 'border-line bg-surface-2'}`}
    >
      <Text
        variant="secondary"
        tone={selected ? 'accent-ink' : 'ink'}
        className={selected ? 'font-semibold' : ''}
      >
        {label}
      </Text>
    </PressableScale>
  );
}
