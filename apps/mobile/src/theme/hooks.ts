import { DarkTheme, DefaultTheme, type Theme } from 'expo-router';
import { useColorScheme } from 'nativewind';
import { useReducedMotion } from 'react-native-reanimated';

import { colors } from './tokens';

/** Resolved palette for props that cannot take class names (icons, SVG, native options). */
export function useColors() {
  const { colorScheme } = useColorScheme();
  return colors[colorScheme === 'dark' ? 'dark' : 'light'];
}

/** True when the OS "Remove animations" setting is on (PRD §13.3). */
export const useReduceMotion = useReducedMotion;

/** React Navigation theme from the tokens, so screens, tabs and transitions use `bg`, not white. */
export function useNavigationTheme(): Theme {
  const { colorScheme } = useColorScheme();
  const dark = colorScheme === 'dark';
  const c = colors[dark ? 'dark' : 'light'];
  return {
    ...(dark ? DarkTheme : DefaultTheme),
    colors: {
      primary: c.accent,
      background: c.bg,
      card: c.surface,
      text: c.ink,
      border: c.line,
      notification: c.danger,
    },
  };
}
