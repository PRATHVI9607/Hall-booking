import { isAuthError } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';

import i18n from '@/i18n';
import { errorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export const googleEnabled = !!process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

// Supabase Auth error codes we have specific copy for (i18n `authErrors.*`).
const AUTH_CODES = new Set([
  'invalid_credentials',
  'email_not_confirmed',
  'user_already_exists',
  'email_exists',
  'weak_password',
  'same_password',
  'over_email_send_rate_limit',
  'over_request_rate_limit',
  'mfa_verification_failed',
  'insufficient_aal',
  'reauthentication_needed',
]);

/** Friendly copy for Supabase Auth errors; anything else goes through the shared error map. */
export function authErrorMessage(err: unknown): string {
  if (isAuthError(err) && err.code && AUTH_CODES.has(err.code)) {
    return i18n.t(`authErrors.${err.code}`);
  }
  return errorMessage(err);
}

function check<T extends { error: unknown }>(res: T): T {
  if (res.error) throw res.error;
  return res;
}

export async function signInWithPassword(email: string, password: string) {
  check(await supabase.auth.signInWithPassword({ email: email.trim(), password }));
}

/** True when the account has TOTP and this session still needs the 6-digit code. */
export async function needsMfa(): Promise<boolean> {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return data?.nextLevel === 'aal2' && data.currentLevel !== 'aal2';
}

export async function signUp(fullName: string, email: string, password: string) {
  check(
    await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim() },
        emailRedirectTo: Linking.createURL('/sign-in'),
      },
    }),
  );
}

export async function resendVerification(email: string) {
  check(await supabase.auth.resend({ type: 'signup', email }));
}

/** Re-reads the user from the server; true once the email link was opened. */
export async function refreshEmailVerified(): Promise<boolean> {
  const { data } = await supabase.auth.refreshSession();
  return !!data.user?.email_confirmed_at;
}

export async function sendPasswordReset(email: string) {
  check(
    await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: Linking.createURL('/reset-password'),
    }),
  );
}

export async function updatePassword(password: string) {
  check(await supabase.auth.updateUser({ password }));
}

/** True when the signed-in account has an email + password (not only Google). */
export async function hasPassword(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  const providers = data.session?.user.app_metadata.providers as string[] | undefined;
  return !!providers?.includes('email');
}

/**
 * Step-up: a fresh sign-in on this device with the current password (or Google, when the
 * account has no password), then the TOTP code when 2FA is on. This is what the server checks
 * before UPI changes (signed `amr` timestamp + aal2) and what Supabase requires for a password
 * change (`secure_password_change`). A wrong password changes nothing.
 */
export async function reauthenticate(
  how: { password: string } | { google: true },
  code: string | null,
) {
  if ('password' in how) {
    const { data } = await supabase.auth.getSession();
    const email = data.session?.user.email;
    if (!email) throw new Error('AUTH_REQUIRED');
    check(await supabase.auth.signInWithPassword({ email, password: how.password }));
  } else if (!(await signInWithGoogle())) {
    throw new Error('AUTH_REQUIRED');
  }
  if (await needsMfa()) {
    if (!code) throw new Error('MFA_REQUIRED');
    await verifyTotp(code);
  }
}

/** Change password: proves the current one first (and the TOTP code when 2FA is on). */
export async function changePassword(current: string, next: string, code: string | null) {
  await reauthenticate({ password: current }, code);
  await updatePassword(next);
}

/** Verifies a TOTP code against the user's verified factor (session becomes aal2). */
export async function verifyTotp(code: string) {
  const { data } = check(await supabase.auth.mfa.listFactors());
  const factor = data?.totp.find((f) => f.status === 'verified');
  if (!factor) throw new Error('MFA_REQUIRED');
  check(await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code }));
}

/** Native Google sign-in → Supabase session. Resolves false when the user backs out. */
export async function signInWithGoogle(): Promise<boolean> {
  const { GoogleSignin, isSuccessResponse } =
    await import('@react-native-google-signin/google-signin');
  GoogleSignin.configure({ webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID });
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const res = await GoogleSignin.signIn();
  if (!isSuccessResponse(res)) return false;
  if (!res.data.idToken) throw new Error('UNKNOWN');
  check(await supabase.auth.signInWithIdToken({ provider: 'google', token: res.data.idToken }));
  return true;
}

export async function signOut() {
  await supabase.auth.signOut();
}
