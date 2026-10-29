/**
 * Every error code in Eventora, defined once (PRD §11, §16).
 * SQL raises the bare code (`raise exception 'SLOT_TAKEN'`); Edge Functions return
 * `{ error: { code, message } }`. The app maps codes to final copy in one file.
 */
export const ERROR_MESSAGES = {
  AUTH_REQUIRED: 'Please sign in to continue.',
  EMAIL_NOT_VERIFIED: 'Please verify your email first. Check your inbox for the link.',
  HALL_NOT_BOOKABLE: 'This hall is not taking bookings right now.',
  SLOT_TAKEN: 'This slot was just booked. Pick another time.',
  SLOT_INVALID: 'This time is not available at this hall. Pick another slot.',
  OUTSIDE_BOOKING_WINDOW: 'This date is outside the booking window for this hall.',
  CAPACITY_EXCEEDED: 'Guest count is more than this hall allows.',
  TOO_MANY_HOLDS: 'You have too many slots on hold. Finish or release one first.',
  BOOKING_NOT_FOUND: 'We could not find this booking.',
  INVALID_STATUS: 'This booking cannot be changed in its current state.',
  HOLD_EXPIRED: 'Your hold expired. Pick the slot again.',
  PAYMENT_WINDOW_CLOSED: 'The time to pay for this booking is over. Pick the slot again.',
  UTR_INVALID: 'Enter the 12-digit UTR from your UPI app.',
  UTR_ALREADY_USED: 'This UTR was already used for another payment.',
  UPI_ID_INVALID: 'Enter a valid UPI ID, like name@bank.',
  PROOF_REQUIRED: 'Add a screenshot of the payment.',
  NOT_ALLOWED: 'You are not allowed to do this.',
  MFA_REQUIRED: 'Enter your authenticator code to continue.',
  REVIEW_NOT_ALLOWED: 'You can review a hall only after your event is completed.',
  REVIEW_EDIT_WINDOW_CLOSED: 'Reviews can no longer be edited.',
  BLOCK_CONFLICT: 'This time overlaps a booking or another block.',
  HALL_INCOMPLETE: 'Finish the hall details before sending it for review.',
  RATE_LIMITED: 'Too many tries. Wait a minute and try again.',
  RECENT_LOGIN_REQUIRED: 'For your safety, sign in again to continue.',
  ACTIVE_BOOKINGS_EXIST: 'You have live bookings. Finish or cancel them first.',
  VALIDATION_FAILED: 'Some details are not valid. Check and try again.',
  NETWORK_OFFLINE: "You're offline. Check your connection and try again.",
  UNKNOWN: 'Something went wrong. Try again.',
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;

/** Error contract for every Edge Function and RPC (PRD §11). */
export type ApiError = { error: { code: ErrorCode; message: string } };

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && Object.hasOwn(ERROR_MESSAGES, value);
}

export function apiError(code: ErrorCode, message: string = ERROR_MESSAGES[code]): ApiError {
  return { error: { code, message } };
}

/**
 * Extracts an ErrorCode from anything thrown or returned: an ApiError body, a PostgREST /
 * supabase-js error (`{ code: 'P0001', message: 'SLOT_TAKEN' }`), an Error, or a string.
 * Falls back to UNKNOWN.
 */
export function parseErrorCode(err: unknown): ErrorCode {
  if (err == null) return 'UNKNOWN';
  if (typeof err === 'object') {
    const body = (err as { error?: { code?: unknown } }).error;
    if (body && isErrorCode(body.code)) return body.code;
    const code = (err as { code?: unknown }).code;
    if (isErrorCode(code)) return code;
  }
  const message =
    typeof err === 'string'
      ? err
      : typeof (err as { message?: unknown }).message === 'string'
        ? (err as { message: string }).message
        : '';
  for (const token of message.match(/\b[A-Z][A-Z_]+\b/g) ?? []) {
    if (isErrorCode(token)) return token;
  }
  // fetch() in React Native / browsers / Deno
  if (/network request failed|failed to fetch|network ?error/i.test(message)) {
    return 'NETWORK_OFFLINE';
  }
  return 'UNKNOWN';
}
