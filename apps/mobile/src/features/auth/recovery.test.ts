import { recoveryCode } from './recovery';

describe('recoveryCode', () => {
  it('reads the PKCE code from the link query', () => {
    expect(recoveryCode('mantapa://reset-password?code=abc-123')).toBe('abc-123');
    expect(recoveryCode('mantapa://reset-password?type=recovery&code=a%2Bb')).toBe('a+b');
  });

  it('ignores implicit-flow tokens (a crafted link must not set a session)', () => {
    expect(
      recoveryCode('mantapa://reset-password#access_token=a.b.c&refresh_token=r1&type=recovery'),
    ).toBeNull();
    expect(recoveryCode('mantapa://reset-password#code=abc')).toBeNull();
  });

  it('is null without a code', () => {
    expect(recoveryCode(null)).toBeNull();
    expect(recoveryCode('mantapa://reset-password')).toBeNull();
    expect(recoveryCode('mantapa://reset-password?code=')).toBeNull();
  });
});
