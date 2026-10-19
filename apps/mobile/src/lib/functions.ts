import { type ApiError, ERROR_MESSAGES, type ErrorCode, isErrorCode } from '@mantapa/shared';
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from './supabase';

/**
 * Error from an Edge Function, shaped like the PRD §11 contract (`{ error: { code, message } }`)
 * so `parseErrorCode` / `errorMessage` (lib/errors.ts) map it to app copy.
 */
export class FunctionError extends Error implements ApiError {
  readonly error: ApiError['error'];
  readonly status?: number;

  constructor(code: ErrorCode, message: string = ERROR_MESSAGES[code], status?: number) {
    super(code);
    this.name = 'FunctionError';
    this.error = { code, message };
    this.status = status;
  }
}

function codeForStatus(status: number): ErrorCode {
  if (status === 401) return 'AUTH_REQUIRED';
  if (status === 403) return 'NOT_ALLOWED';
  if (status === 429) return 'RATE_LIMITED';
  return 'UNKNOWN';
}

/** Turns what supabase.functions.invoke returns as `error` into a FunctionError. */
export async function toFunctionError(error: unknown): Promise<FunctionError> {
  if (error instanceof FunctionsHttpError) {
    const response = error.context as Response;
    try {
      const body = (await response.json()) as Partial<ApiError> | null;
      const code = body?.error?.code;
      if (isErrorCode(code)) return new FunctionError(code, body?.error?.message, response.status);
    } catch {
      // Non-JSON body (gateway error page): fall back to the status code.
    }
    return new FunctionError(codeForStatus(response.status), undefined, response.status);
  }
  if (error instanceof FunctionsFetchError) return new FunctionError('NETWORK_OFFLINE');
  return new FunctionError('UNKNOWN');
}

/** POSTs JSON to an Edge Function with the user's JWT. Throws FunctionError. */
export async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(name, { body });
  if (error) throw await toFunctionError(error);
  return data as T;
}
