import { describe, expect, it } from 'vitest';

import { apiError, ERROR_MESSAGES, isErrorCode, parseErrorCode } from './errors.ts';

describe('error codes', () => {
  it('builds the error contract with the default message', () => {
    expect(apiError('SLOT_TAKEN')).toEqual({
      error: { code: 'SLOT_TAKEN', message: ERROR_MESSAGES.SLOT_TAKEN },
    });
  });

  it('recognises only defined codes', () => {
    expect(isErrorCode('SLOT_TAKEN')).toBe(true);
    expect(isErrorCode('toString')).toBe(false);
    expect(isErrorCode('NOPE')).toBe(false);
  });
});

describe('parseErrorCode', () => {
  it('reads a PostgREST error raised by SQL', () => {
    expect(parseErrorCode({ code: 'P0001', message: 'SLOT_TAKEN', details: null })).toBe(
      'SLOT_TAKEN',
    );
  });

  it('finds the code inside a longer message', () => {
    expect(parseErrorCode(new Error('ERROR:  HOLD_EXPIRED: hold ended at 10:00'))).toBe(
      'HOLD_EXPIRED',
    );
  });

  it('reads an Edge Function error body', () => {
    expect(parseErrorCode({ error: { code: 'RATE_LIMITED', message: 'x' } })).toBe('RATE_LIMITED');
  });

  it('reads a plain string', () => {
    expect(parseErrorCode('TOO_MANY_HOLDS')).toBe('TOO_MANY_HOLDS');
  });

  it('maps fetch failures to NETWORK_OFFLINE', () => {
    expect(parseErrorCode(new TypeError('Network request failed'))).toBe('NETWORK_OFFLINE');
  });

  it('falls back to UNKNOWN', () => {
    expect(parseErrorCode(null)).toBe('UNKNOWN');
    expect(parseErrorCode(new Error('duplicate key value violates unique constraint'))).toBe(
      'UNKNOWN',
    );
    expect(parseErrorCode({ code: '23505', message: 'UNIQUE_VIOLATION' })).toBe('UNKNOWN');
  });
});
