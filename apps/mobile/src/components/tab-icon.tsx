import type { LucideIcon } from 'lucide-react-native';
import type { ColorValue } from 'react-native';

/** Adapts a lucide icon to the expo-router `tabBarIcon` option. */
export function tabIcon(Icon: LucideIcon) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Icon color={color as string} size={size} />;
  };
}
