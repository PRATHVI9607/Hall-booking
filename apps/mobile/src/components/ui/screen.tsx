import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { type Edge, useSafeAreaInsets } from 'react-native-safe-area-context';

import { OfflineBanner } from './offline-banner';

type ScreenProps = {
  children: ReactNode;
  /** Wrap content in a ScrollView. */
  scroll?: boolean;
  /** Safe-area edges to pad. Tab screens skip 'bottom' (the tab bar handles it). */
  edges?: Edge[];
  className?: string;
  /** Screen-specific offline copy for the banner. */
  offlineLabel?: string;
};

/** Screen shell: app background, safe area, offline banner, 16dp gutters (PRD §13.3). */
export function Screen({
  children,
  scroll = false,
  edges = ['top'],
  className = '',
  offlineLabel,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const top = edges.includes('top') ? insets.top : 0;
  const bottom = edges.includes('bottom') ? insets.bottom : 0;
  if (scroll) {
    return (
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} className="bg-bg">
        {/* The top inset is a fixed bar, not scroll padding: content must not scroll under the status bar. */}
        <View style={{ height: top }} />
        <ScrollView
          className="flex-1 bg-bg"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: bottom }}
          contentContainerClassName={`px-gutter ${className}`}
        >
          <View className="-mx-gutter">
            <OfflineBanner label={offlineLabel} />
          </View>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }
  return (
    <View
      className={`flex-1 bg-bg px-gutter ${className}`}
      style={{ paddingTop: top, paddingBottom: bottom }}
    >
      <View className="-mx-gutter">
        <OfflineBanner label={offlineLabel} />
      </View>
      {children}
    </View>
  );
}
