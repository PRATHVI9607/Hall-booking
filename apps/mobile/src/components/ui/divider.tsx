import { View } from 'react-native';

export function Divider({ className = '' }: { className?: string }) {
  return <View accessibilityElementsHidden className={`h-px bg-line ${className}`} />;
}
