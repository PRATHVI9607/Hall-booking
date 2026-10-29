import '../global.css';
import '@/i18n';

import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { colorScheme } from 'nativewind';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Toaster } from '@/components/ui/toast';
import { VersionGate } from '@/features/app-config/version-gate';
import { ManagerPinGate } from '@/features/manager-lock/gate';
import { startAuthListener } from '@/features/auth/listener';
import { persistOptions, queryClient } from '@/lib/query';
import { scrubEvent } from '@/lib/sentry-scrub';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';
import { useNavigationTheme, useReduceMotion } from '@/theme/hooks';

// Figtree is embedded at build time by the expo-font config plugin (app.config.ts), so there is
// nothing to load at runtime; the splash waits only for the stored session (PRD §12.4).
void SplashScreen.preventAutoHideAsync();

function initSentry() {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!dsn) return;
  // Loaded after first paint to keep it off the cold-start path.
  void import('@sentry/react-native').then((Sentry) =>
    Sentry.init({
      dsn,
      environment: process.env.EXPO_PUBLIC_APP_ENV,
      tracesSampleRate: 0.2,
      sendDefaultPii: false,
      // No personal data in crash reports: names, emails, phones, UPI IDs, UTRs, bodies.
      beforeSend: (event) => scrubEvent(event),
      beforeBreadcrumb: (crumb) => scrubEvent(crumb),
    }),
  );
}

export default function RootLayout() {
  const ready = useAuthStore((s) => s.ready);
  const theme = useThemeStore((s) => s.preference);
  const navigationTheme = useNavigationTheme();
  const reduceMotion = useReduceMotion();

  useEffect(() => startAuthListener(), []);
  useEffect(() => colorScheme.set(theme), [theme]);
  useEffect(() => {
    if (!ready) return;
    void SplashScreen.hideAsync();
    initSentry();
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
          <ThemeProvider value={navigationTheme}>
            <BottomSheetModalProvider>
              <StatusBar style="auto" />
              <VersionGate>
                <ManagerPinGate>
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      animation: reduceMotion ? 'none' : 'slide_from_right',
                    }}
                  >
                    <Stack.Screen
                      name="hall/[id]/photos"
                      options={{ animation: reduceMotion ? 'none' : 'fade' }}
                    />
                  </Stack>
                </ManagerPinGate>
              </VersionGate>
              <Toaster />
            </BottomSheetModalProvider>
          </ThemeProvider>
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
