import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Sticky bottom action area (thumb zone, PRD §13.3). The one soft shadow besides sheets.
 * Place it after the scroll view, outside it.
 */
export function BottomBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      className="border-t border-line bg-surface px-gutter pt-3"
      style={{
        paddingBottom: Math.max(insets.bottom, 12),
        elevation: 8,
        shadowColor: '#000',
        shadowOpacity: 0.08,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: -2 },
      }}
    >
      {children}
    </View>
  );
}
