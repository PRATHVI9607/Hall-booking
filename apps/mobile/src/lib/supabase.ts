import type { Database } from '@mantapa/shared';
import { createClient, processLock } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { kvStorage } from './storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  throw new Error(
    'Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY (see .env.example).',
  );
}

export const supabase = createClient<Database>(url, anonKey, {
  auth: {
    storage: kvStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    // PKCE: email links carry a one-time code that only this device can exchange (see recovery.ts).
    flowType: 'pkce',
    lock: processLock,
  },
});

// Refresh tokens only while the app is in the foreground (supabase-js React Native guidance).
AppState.addEventListener('change', (state) => {
  if (state === 'active') void supabase.auth.startAutoRefresh();
  else void supabase.auth.stopAutoRefresh();
});
