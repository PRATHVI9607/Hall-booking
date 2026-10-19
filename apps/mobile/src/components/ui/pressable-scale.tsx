import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { useReduceMotion } from '@/theme/hooks';
import { motion } from '@/theme/tokens';

const pressedStyle: ViewStyle = { transform: [{ scale: motion.pressScale }] };

/**
 * Pressable with the 0.98 press scale (PRD §13.3). No scaling under "Reduce motion".
 * A plain Pressable, not Animated.createAnimatedComponent(Pressable): NativeWind's className
 * is silently dropped on that wrapper (buttons rendered unstyled on device).
 */
export function PressableScale({
  style,
  ...props
}: Omit<PressableProps, 'style'> & { className?: string; style?: StyleProp<ViewStyle> }) {
  const reduceMotion = useReduceMotion();
  return (
    <Pressable
      style={({ pressed }) => [pressed && !reduceMotion ? pressedStyle : null, style]}
      {...props}
    />
  );
}
