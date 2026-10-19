import { uuid } from 'expo';
import * as SecureStore from 'expo-secure-store';
import { createMMKV } from 'react-native-mmkv';

const KEY_NAME = 'mmkv-encryption-key';

/**
 * The MMKV encryption key lives in the Android Keystore via SecureStore; created once on first
 * launch. Read synchronously so the session restores before the splash hides (PRD §12.4, §14.1).
 */
function encryptionKey(): string {
  const existing = SecureStore.getItem(KEY_NAME);
  if (existing) return existing;
  // 32 hex chars = 32-byte AES-256 key string; entropy comes from the native v4 UUID
  // (SecureRandom, 122 bits). Hermes has no crypto.getRandomValues.
  const key = uuid.v4().replaceAll('-', '');
  SecureStore.setItem(KEY_NAME, key);
  return key;
}

/** App-wide encrypted key-value store: auth session, query cache, persisted UI state. */
export const storage = createMMKV({
  id: 'mantapa',
  encryptionKey: encryptionKey(),
  encryptionType: 'AES-256',
});

/** Web-Storage-shaped adapter for supabase-js, the query persister and zustand `persist`. */
export const kvStorage = {
  getItem: (key: string): string | null => storage.getString(key) ?? null,
  setItem: (key: string, value: string): void => storage.set(key, value),
  removeItem: (key: string): void => {
    storage.remove(key);
  },
};
