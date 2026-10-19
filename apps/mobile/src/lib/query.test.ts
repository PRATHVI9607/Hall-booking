import { shouldPersistQuery, shouldRetry } from './query';

describe('shouldRetry', () => {
  it('retries network failures and 5xx a limited number of times', () => {
    const offline = new TypeError('Network request failed');
    expect(shouldRetry(0, offline)).toBe(true);
    expect(shouldRetry(1, { status: 503, message: 'Service Unavailable' })).toBe(true);
    expect(shouldRetry(2, offline)).toBe(false);
  });

  it('never retries 4xx, Postgres or business errors', () => {
    expect(shouldRetry(0, { status: 401, message: 'JWT expired' })).toBe(false);
    expect(shouldRetry(0, { code: 'P0001', message: 'SLOT_TAKEN' })).toBe(false);
    expect(shouldRetry(0, { code: '23505', message: 'duplicate key' })).toBe(false);
    expect(shouldRetry(0, { code: 'PGRST116', message: 'no rows' })).toBe(false);
    expect(shouldRetry(0, { error: { code: 'RATE_LIMITED', message: '' } })).toBe(false);
  });
});

describe('shouldPersistQuery', () => {
  const q = (key: unknown[], status = 'success') =>
    ({ queryKey: key, state: { status } }) as unknown as Parameters<typeof shouldPersistQuery>[0];

  it('persists only whitelisted, successful queries', () => {
    expect(shouldPersistQuery(q(['halls', { city: 'Udupi' }]))).toBe(true);
    expect(shouldPersistQuery(q(['bookings', 'mine']))).toBe(true);
    expect(shouldPersistQuery(q(['app_config']))).toBe(true);
    expect(shouldPersistQuery(q(['availability', 'h1', '2026-11']))).toBe(false);
    expect(shouldPersistQuery(q(['hall', 'h1'], 'error'))).toBe(false);
  });

  it('never writes a "Nearest" search (it holds the device position) to disk', () => {
    expect(shouldPersistQuery(q(['halls', { sort: 'nearest', near: { lat: 13, lng: 74 } }]))).toBe(
      false,
    );
    expect(shouldPersistQuery(q(['halls', { sort: 'relevance', near: null }]))).toBe(true);
  });
});
