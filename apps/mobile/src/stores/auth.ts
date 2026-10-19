import type { Session, User } from '@supabase/supabase-js';
import { create } from 'zustand';

export type Profile = { is_manager: boolean; is_admin: boolean };

type AuthState = {
  /** True once the stored session has been read (splash stays up until then). */
  ready: boolean;
  session: Session | null;
  user: User | null;
  /** Null until loaded, or when signed out. */
  profile: Profile | null;
  /** Authenticator assurance level of the current session: 'aal1' | 'aal2'. */
  aal: string | null;
};

/** Written only by features/auth/listener.ts. */
export const useAuthStore = create<AuthState>()(() => ({
  ready: false,
  session: null,
  user: null,
  profile: null,
  aal: null,
}));
