import { existsSync } from 'node:fs';

import type { ExpoConfig } from 'expo/config';

// EXPO_PUBLIC_* values (see .env.example) are inlined by Metro and read in app code
// via process.env; this file only holds native build config.
// Firebase config for FCM push; gitignored, written from a secret in CI.
const googleServicesFile = existsSync('./google-services.json')
  ? './google-services.json'
  : undefined;

const config: ExpoConfig = {
  name: 'Mantapa',
  slug: 'mantapa',
  scheme: 'mantapa',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'automatic',
  runtimeVersion: { policy: 'appVersion' },
  ios: {
    bundleIdentifier: 'com.mantapa.app',
  },
  android: {
    package: 'com.mantapa.app',
    allowBackup: false,
    // Pulled in by expo-image-picker (video) and the dev client; Mantapa needs neither.
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
    googleServicesFile,
    adaptiveIcon: {
      backgroundColor: '#2E6A55',
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    output: 'static',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-dev-client',
    'expo-secure-store',
    ['expo-notifications', { color: '#2E6A55' }],
    // Foreground only, asked on tap: pin a hall, or sort halls by distance (never stored).
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Mantapa uses your location only when you ask: to pin your hall or sort halls by distance.',
        isAndroidBackgroundLocationEnabled: false,
        isAndroidForegroundServiceEnabled: false,
      },
    ],
    '@react-native-google-signin/google-signin',
    '@sentry/react-native/expo',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#F4F6F5',
        image: './assets/images/splash-icon.png',
        imageWidth: 120,
        dark: { backgroundColor: '#0E1412' },
      },
    ],
    [
      'expo-font',
      {
        ios: {
          fonts: ['./assets/fonts/Figtree-Regular.ttf', './assets/fonts/Figtree-SemiBold.ttf'],
        },
        android: {
          fonts: [
            {
              fontFamily: 'Figtree',
              fontDefinitions: [
                { path: './assets/fonts/Figtree-Regular.ttf', weight: 400 },
                { path: './assets/fonts/Figtree-SemiBold.ttf', weight: 600 },
              ],
            },
          ],
        },
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          // HTTPS only in release (debug builds keep cleartext for Metro).
          usesCleartextTraffic: false,
          // Compressed native libs: arm64 APK 43 MB -> under the 25 MB budget (PRD §12.4).
          useLegacyPackaging: true,
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
        },
      },
    ],
    './plugins/with-abi-splits',
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
