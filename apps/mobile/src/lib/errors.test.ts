import { ERROR_MESSAGES, type ErrorCode } from '@mantapa/shared';

import en from '@/i18n/en.json';

import { errorMessage } from './errors';

describe('error copy', () => {
  const codes = Object.keys(ERROR_MESSAGES) as ErrorCode[];

  it('has English copy for every shared error code, and nothing extra', () => {
    expect(Object.keys(en.errors).sort()).toEqual([...codes].sort());
  });

  it.each(codes)('%s copy is a full sentence', (code) => {
    expect(en.errors[code]).toMatch(/^[A-Z].*\.$/);
  });

  it('maps a raised SQL code to its copy', () => {
    expect(errorMessage({ code: 'P0001', message: 'SLOT_TAKEN' })).toBe(en.errors.SLOT_TAKEN);
  });

  it('falls back to UNKNOWN copy', () => {
    expect(errorMessage(new Error('boom'))).toBe(en.errors.UNKNOWN);
  });
});
