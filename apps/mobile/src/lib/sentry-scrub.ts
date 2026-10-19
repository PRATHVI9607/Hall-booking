/**
 * No personal data in crash reports (privacy policy): Sentry's beforeSend runs every event
 * through scrubEvent. Drops request bodies/cookies and user details (keeps only the opaque
 * user id), and masks emails, UPI IDs, phone numbers and UTRs in every remaining string.
 */

// name@domain covers both emails and UPI IDs (name@bank).
const AT_ADDRESS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g;
// 10+ digit runs (spaces/dashes allowed): phone numbers, 12-digit UTRs, account numbers.
const LONG_NUMBER = /\+?\d(?:[\s-]?\d){9,}/g;
const MASK = '[redacted]';

export function scrubText(value: string): string {
  return value.replace(AT_ADDRESS, MASK).replace(LONG_NUMBER, MASK);
}

function scrubDeep(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = scrubDeep(v, depth + 1);
  return out;
}

type SentryLike = {
  user?: { id?: string | number } & Record<string, unknown>;
  request?: Record<string, unknown>;
};

export function scrubEvent<T extends object>(event: T): T {
  const e = scrubDeep(event, 0) as T & SentryLike;
  if (e.user) e.user = e.user.id !== undefined ? { id: e.user.id } : undefined;
  if (e.request) {
    delete e.request.data;
    delete e.request.cookies;
    delete e.request.query_string;
  }
  return e;
}
