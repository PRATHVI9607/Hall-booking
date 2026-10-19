import { useColorScheme } from 'nativewind';
import { Toaster as SonnerToaster } from 'sonner-native';

import { useColors } from '@/theme/hooks';
import { fontFamily, radius } from '@/theme/tokens';

/** Call `toast('Request sent')`; echo the button's verb (PRD §13.5). */
export { toast } from 'sonner-native';

export function Toaster() {
  const { colorScheme } = useColorScheme();
  const c = useColors();
  return (
    <SonnerToaster
      theme={colorScheme === 'dark' ? 'dark' : 'light'}
      position="bottom-center"
      // Above the tab bars and sticky CTAs, which a toast would otherwise cover for its whole life.
      offset={72}
      maxFontSizeMultiplier={1.3}
      toastOptions={{
        style: {
          backgroundColor: c.surface,
          borderColor: c.line,
          borderWidth: 1,
          borderRadius: radius.card,
        },
        titleStyle: { color: c.ink, fontFamily },
        descriptionStyle: { color: c['ink-muted'], fontFamily },
      }}
    />
  );
}
