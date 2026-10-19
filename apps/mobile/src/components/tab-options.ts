import { useColors } from '@/theme/hooks';
import { fontFamily } from '@/theme/tokens';

/** Shared bottom-tab styling for customer and manager tabs. */
export function useTabScreenOptions() {
  const c = useColors();
  return {
    headerShown: false,
    tabBarActiveTintColor: c.accent,
    tabBarInactiveTintColor: c['ink-muted'],
    tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line },
    tabBarLabelStyle: { fontFamily },
    // Labels stay fixed-size so five tabs never wrap at large font scales (user-approved).
    tabBarAllowFontScaling: false,
    tabBarBadgeStyle: { backgroundColor: c.danger, color: c['accent-ink'], fontFamily },
  } as const;
}
