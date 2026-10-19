export type Strength = 0 | 1 | 2 | 3 | 4;

/**
 * Rough password strength for the sign-up meter: 0 too short, 1 weak … 4 very strong.
 * Length matters most; variety of character classes adds a little. Not a security control
 * (Supabase Auth enforces the minimum length).
 */
export function passwordStrength(password: string): Strength {
  if (password.length < 8) return 0;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  const repetitive = /^(.)\1+$/.test(password) || /^(?:0123|1234|abcd|pass|qwer)/i.test(password);
  let score = 1 + (password.length >= 12 ? 1 : 0) + (password.length >= 16 ? 1 : 0);
  if (classes >= 3) score += 1;
  if (repetitive) score = 1;
  return Math.min(4, score) as Strength;
}
