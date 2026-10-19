import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase';

const ASKED_KEY = 'push-asked';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

async function ensureChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Bookings',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
}

/** Expo push token → push_tokens. No-op without a device, permission or EAS project id. */
async function registerToken() {
  const projectId =
    Constants.easConfig?.projectId ??
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  if (!Device.isDevice || !projectId) return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const { error } = await supabase.rpc('register_push_token', {
    p_token: token,
    p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
  });
  if (error) throw error;
}

export async function pushPermissionGranted(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

/** Whether to show the "turn on notifications" prompt (asked once, after a first booking). */
export function shouldOfferPush(): boolean {
  return storage.getBoolean(ASKED_KEY) !== true;
}

export function dismissPushOffer() {
  storage.set(ASKED_KEY, true);
}

/** Asks for permission (once) and registers the token. Returns whether push is on. */
export async function enablePush(): Promise<boolean> {
  storage.set(ASKED_KEY, true);
  await ensureChannel();
  const { granted } = await Notifications.requestPermissionsAsync();
  if (granted) await registerToken().catch(() => undefined);
  return granted;
}

/** Re-registers on launch when already allowed (tokens can rotate). */
export async function refreshPushToken() {
  if (await pushPermissionGranted()) await registerToken().catch(() => undefined);
}

/**
 * Local "hold about to expire" reminder 2 minutes before `expiresAt` (PRD §8). Only scheduled
 * when notifications are already allowed; returns the id to cancel, or null.
 */
export async function scheduleHoldReminder(
  expiresAt: string,
  title: string,
  body: string,
  data: Record<string, string>,
): Promise<string | null> {
  const fireAt = Date.parse(expiresAt) - 2 * 60_000;
  if (fireAt < Date.now() + 5000 || !(await pushPermissionGranted())) return null;
  await ensureChannel();
  return Notifications.scheduleNotificationAsync({
    content: { title, body, data },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(fireAt) },
  });
}

export function cancelReminder(id: string) {
  return Notifications.cancelScheduledNotificationAsync(id);
}
