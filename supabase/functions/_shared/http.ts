// HTTP plumbing shared by every function: CORS, JSON responses, the PRD §11 error contract
// (`{ error: { code, message } }` with codes from packages/shared), input validation.
import { ERROR_MESSAGES, type ErrorCode, isErrorCode } from '@mantapa/shared/errors.ts';
import type { z } from 'zod';

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

const STATUS: Partial<Record<ErrorCode, number>> = {
  AUTH_REQUIRED: 401,
  RECENT_LOGIN_REQUIRED: 401,
  EMAIL_NOT_VERIFIED: 403,
  NOT_ALLOWED: 403,
  MFA_REQUIRED: 403,
  BOOKING_NOT_FOUND: 404,
  VALIDATION_FAILED: 400,
  RATE_LIMITED: 429,
  SLOT_TAKEN: 409,
  INVALID_STATUS: 409,
  ACTIVE_BOOKINGS_EXIST: 409,
  HOLD_EXPIRED: 409,
  HALL_NOT_BOOKABLE: 409,
  UNKNOWN: 500,
};

/** A failure that becomes `{ error: { code, message } }`. */
export class HttpError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  constructor(code: ErrorCode, opts: { status?: number; message?: string; cause?: unknown } = {}) {
    super(opts.message ?? ERROR_MESSAGES[code], { cause: opts.cause });
    this.name = 'HttpError';
    this.code = code;
    this.status = opts.status ?? STATUS[code] ?? 400;
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function errorResponse(err: HttpError): Response {
  return json({ error: { code: err.code, message: err.message } }, err.status);
}

/**
 * Wraps a handler: answers CORS preflight, enforces the method, and turns anything thrown
 * into the error contract. Unexpected errors are logged and returned as UNKNOWN (no details).
 */
export function serveJson(
  method: 'POST' | 'GET',
  fn: (req: Request) => Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== method) {
      return errorResponse(
        new HttpError('VALIDATION_FAILED', { status: 405, message: 'Method not allowed.' }),
      );
    }
    try {
      return await fn(req);
    } catch (err) {
      if (err instanceof HttpError) {
        if (err.status >= 500) console.error(err.code, err.cause ?? err);
        return errorResponse(err);
      }
      console.error('unhandled', err);
      return errorResponse(new HttpError('UNKNOWN'));
    }
  };
}

/** Parses the JSON body against `schema`; anything else is VALIDATION_FAILED. */
export async function parseBody<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError('VALIDATION_FAILED');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError('VALIDATION_FAILED');
  return parsed.data;
}

/**
 * Maps a PostgREST / supabase-js error to HttpError. SQL raises bare codes
 * (`raise exception 'SLOT_TAKEN'` -> `{ code: 'P0001', message: 'SLOT_TAKEN' }`).
 */
export function dbError(err: { message?: string; code?: string } | null | undefined): HttpError {
  const msg = err?.message ?? '';
  if (err?.code === 'P0001' && isErrorCode(msg)) return new HttpError(msg);
  return new HttpError('UNKNOWN', { cause: err });
}
