/**
 * Reads the PKCE auth code from the password-reset link (`mantapa://reset-password?code=…`).
 * PKCE, not `#access_token=…`: a code only exchanges on the device that asked for the reset (it
 * holds the code verifier), so a crafted mantapa:// link cannot sign the user into someone
 * else's account (login CSRF / session fixation).
 */
export function recoveryCode(url: string | null): string | null {
  const query = url?.split('#')[0]?.split('?')[1];
  if (!query) return null;
  // Manual parse: React Native's URLSearchParams polyfill is incomplete.
  for (const pair of query.split('&')) {
    const [k = '', v = ''] = pair.split('=');
    if (k === 'code' && v) return decodeURIComponent(v);
  }
  return null;
}
