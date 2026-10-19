import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import en from '@/i18n/en.json';

import { errorMessage } from './errors';
import { type FunctionError, invokeFunction, toFunctionError } from './functions';
import { supabase } from './supabase';

jest.mock('./supabase', () => ({ supabase: { functions: { invoke: jest.fn() } } }));
const invoke = supabase.functions.invoke as jest.Mock;

function httpError(status: number, body: string) {
  return new FunctionsHttpError(new Response(body, { status }));
}

describe('Edge Function errors (PRD §11 contract)', () => {
  it('maps SLOT_TAKEN from the error body to friendly copy', async () => {
    invoke.mockResolvedValueOnce({
      data: null,
      error: httpError(409, JSON.stringify({ error: { code: 'SLOT_TAKEN', message: 'x' } })),
    });
    const err = (await invokeFunction('payments-create-order', { booking_id: 'b' }).catch(
      (e: unknown) => e,
    )) as FunctionError;
    expect(err.error.code).toBe('SLOT_TAKEN');
    expect(err.status).toBe(409);
    expect(errorMessage(err)).toBe(en.errors.SLOT_TAKEN);
  });

  it('falls back to the HTTP status when the body has no known code', async () => {
    expect((await toFunctionError(httpError(429, 'Too Many Requests'))).error.code).toBe(
      'RATE_LIMITED',
    );
    expect((await toFunctionError(httpError(401, '{}'))).error.code).toBe('AUTH_REQUIRED');
    expect((await toFunctionError(httpError(500, '<html>'))).error.code).toBe('UNKNOWN');
  });

  it('treats a failed fetch as offline', async () => {
    const err = await toFunctionError(new FunctionsFetchError(new TypeError('fail')));
    expect(errorMessage(err)).toBe(en.errors.NETWORK_OFFLINE);
  });

  it('returns data on success and sends the body as JSON', async () => {
    invoke.mockResolvedValueOnce({ data: { ok: true }, error: null });
    await expect(invokeFunction('health', { a: 1 })).resolves.toEqual({ ok: true });
    expect(invoke).toHaveBeenLastCalledWith('health', { body: { a: 1 } });
  });
});
