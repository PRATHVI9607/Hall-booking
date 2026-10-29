import { supabase } from '@/lib/supabase';

function check<T extends { error: unknown }>(res: T): T {
  if (res.error) throw res.error;
  return res;
}

/** The verified TOTP factor, if 2FA is on. */
export async function getTotpFactor() {
  const { data } = check(await supabase.auth.mfa.listFactors());
  return data?.totp.find((f) => f.status === 'verified') ?? null;
}

/** Starts enrolment; returns the QR (SVG markup) and the secret for manual entry. */
export async function startTotpEnroll() {
  // Drop abandoned, unverified attempts first so the new one doesn't clash.
  const { data: list } = check(await supabase.auth.mfa.listFactors());
  for (const f of list?.all ?? []) {
    if (f.factor_type === 'totp' && f.status === 'unverified') {
      await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
  }
  const { data } = check(
    await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Eventora ${Date.now()}` }),
  );
  if (!data) throw new Error('UNKNOWN');
  return {
    factorId: data.id,
    // auth-js prefixes the raw SVG with a data-URI header; SvgXml wants the markup.
    svg: data.totp.qr_code.replace(/^data:image\/svg\+xml;utf-8,/, ''),
    secret: data.totp.secret,
  };
}

export async function confirmTotpEnroll(factorId: string, code: string) {
  check(await supabase.auth.mfa.challengeAndVerify({ factorId, code }));
}

/** Needs an aal2 session (Supabase rule); the caller asks for a code first when needed. */
export async function disableTotp(factorId: string, code: string) {
  check(await supabase.auth.mfa.challengeAndVerify({ factorId, code }));
  check(await supabase.auth.mfa.unenroll({ factorId }));
}
