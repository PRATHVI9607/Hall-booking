import { type ErrorCode, parseErrorCode } from '@mantapa/shared';

import i18n from '@/i18n';

/**
 * The one place error codes become user copy (PRD §13.5: what happened + what to do).
 * Copy lives in i18n/en.json under `errors.<CODE>`; errors.test.ts checks every code has it.
 */
export function errorKey(code: ErrorCode): `errors.${ErrorCode}` {
  return `errors.${code}`;
}

/** Friendly message for anything thrown by supabase-js, an Edge Function or fetch. */
export function errorMessage(err: unknown): string {
  return i18n.t(errorKey(parseErrorCode(err)));
}
