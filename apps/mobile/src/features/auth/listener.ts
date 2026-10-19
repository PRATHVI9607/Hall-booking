import type { Session } from '@supabase/supabase-js';

import { QUERY_CACHE_KEY, queryClient } from '@/lib/query';
import { kvStorage } from '@/lib/storage';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/auth';
import { useBookingDraft } from '@/stores/booking-draft';
import { useModeStore } from '@/stores/mode';

/**
 * Offline with an expired token, supabase-js retries the refresh for up to 30 s before
 * INITIAL_SESSION fires. Never hold the splash that long; the session still applies when it lands.
 */
const SPLASH_MAX_MS = 3000;

/** Reloads capability flags, e.g. after "List your hall" makes the user a manager. */
export async function refreshProfile(userId: string) {
  const { data } = await supabase
    .from('profiles')
    .select('is_manager, is_admin')
    .eq('id', userId)
    .maybeSingle();
  // Ignore a stale response if the user changed meanwhile.
  if (useAuthStore.getState().user?.id !== userId) return;
  useAuthStore.setState({
    profile: { is_manager: !!data?.is_manager, is_admin: !!data?.is_admin },
  });
}

async function applySession(session: Session | null) {
  const { user: prevUser, profile } = useAuthStore.getState();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  useAuthStore.setState({
    ready: true,
    session,
    user: session?.user ?? null,
    aal: session ? (data?.currentLevel ?? null) : null,
  });
  // Token refreshes keep the same user; fetch flags only for a new user or a missing profile.
  if (session && (session.user.id !== prevUser?.id || !profile)) {
    void refreshProfile(session.user.id);
  }
}

/**
 * Mirrors Supabase auth into the auth store. INITIAL_SESSION fires once the stored session is
 * read from MMKV, which is what the splash screen waits for. Returns the unsubscribe function.
 */
export function startAuthListener(): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    // supabase-js: do not await other supabase calls inside this callback (deadlock risk).
    setTimeout(() => {
      if (event === 'SIGNED_OUT') {
        // Sign-out clears cached personal data (PRD §14.1).
        queryClient.clear();
        kvStorage.removeItem(QUERY_CACHE_KEY);
        useBookingDraft.getState().reset();
        useModeStore.getState().setMode('customer');
        useAuthStore.setState({ profile: null });
      }
      void applySession(session);
    }, 0);
  });
  const splashCap = setTimeout(() => useAuthStore.setState({ ready: true }), SPLASH_MAX_MS);
  return () => {
    clearTimeout(splashCap);
    data.subscription.unsubscribe();
  };
}
