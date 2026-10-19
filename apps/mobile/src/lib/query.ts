import { parseErrorCode } from '@mantapa/shared';
import NetInfo from '@react-native-community/netinfo';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { focusManager, onlineManager, type Query, QueryClient } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';

import { kvStorage } from './storage';

/** Offline cache lifetime (PRD §12.3). */
export const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** Only these query roots are written to disk: viewed halls, own bookings, inbox, app config. */
export const PERSISTED_QUERY_ROOTS = [
  'halls',
  'hall',
  'bookings',
  'notifications',
  'app_config',
] as const;

export function shouldPersistQuery(query: Pick<Query, 'queryKey' | 'state'>): boolean {
  // A "Nearest" search carries the device position in its key: never write it to disk.
  const near = (query.queryKey[1] as { near?: unknown } | undefined)?.near;
  return (
    query.state.status === 'success' &&
    (PERSISTED_QUERY_ROOTS as readonly unknown[]).includes(query.queryKey[0]) &&
    !near
  );
}

const MAX_RETRIES = 2;

/**
 * Retry only transient failures (network, 5xx). Never retry 4xx, Postgres/PostgREST errors
 * (deterministic) or our business codes (SLOT_TAKEN etc.): retrying cannot change the answer.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_RETRIES) return false;
  const { status, code } = (error ?? {}) as { status?: unknown; code?: unknown };
  if (typeof status === 'number' && status >= 400 && status < 500) return false;
  if (typeof code === 'string' && /^(PGRST\d+|[0-9A-Z]{5})$/.test(code)) return false;
  const parsed = parseErrorCode(error);
  return parsed === 'NETWORK_OFFLINE' || parsed === 'UNKNOWN';
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 30 * 60_000,
      retry: shouldRetry,
    },
    mutations: {
      // Money and availability writes must never queue and replay later (PRD §12.3 "never queue
      // payments"): run immediately and fail fast offline with NETWORK_OFFLINE copy.
      networkMode: 'always',
      retry: false,
    },
  },
});

// Persisted queries must outlive the in-memory GC, or they would drop out of the saved cache.
for (const root of PERSISTED_QUERY_ROOTS) {
  queryClient.setQueryDefaults([root], { gcTime: CACHE_MAX_AGE_MS });
}

/** MMKV key of the persisted query cache (removed on sign-out). */
export const QUERY_CACHE_KEY = 'query-cache';

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createAsyncStoragePersister({ storage: kvStorage, key: QUERY_CACHE_KEY }),
  maxAge: CACHE_MAX_AGE_MS,
  // A new app version may change response shapes; start with a fresh cache.
  buster: Constants.expoConfig?.version ?? '',
  dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
};

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => setOnline(state.isConnected !== false)),
);

if (Platform.OS !== 'web') {
  focusManager.setEventListener((setFocused) => {
    const sub = AppState.addEventListener('change', (s) => setFocused(s === 'active'));
    return () => sub.remove();
  });
}
