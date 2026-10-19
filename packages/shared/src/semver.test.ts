import { describe, expect, it } from 'vitest';

import { compareSemver, versionGate } from './semver.ts';

describe('compareSemver', () => {
  it.each([
    ['1.0.0', '1.0.0', 0],
    ['1.0.0', '1.0.1', -1],
    ['1.2.0', '1.10.0', -1],
    ['2.0.0', '1.99.99', 1],
    ['v1.4.2', '1.4.2', 0],
    ['1.4.2-beta.1', '1.4.2', 0],
    ['0.10.0', '0.9.9', 1],
  ] as const)('%s vs %s = %i', (a, b, expected) => {
    expect(compareSemver(a, b)).toBe(expected);
  });

  it('throws on malformed versions', () => {
    expect(() => compareSemver('1.0', '1.0.0')).toThrow(RangeError);
    expect(() => compareSemver('1.0.0', 'latest')).toThrow('latest');
  });
});

describe('versionGate', () => {
  it('blocks below the minimum supported version', () => {
    expect(versionGate('1.1.9', { minSupported: '1.2.0', latest: '1.3.0' })).toBe('blocked');
  });

  it('offers an update below the latest version', () => {
    expect(versionGate('1.2.0', { minSupported: '1.2.0', latest: '1.3.0' })).toBe(
      'update_available',
    );
  });

  it('is ok on the latest version', () => {
    expect(versionGate('1.3.0', { minSupported: '1.2.0', latest: '1.3.0' })).toBe('ok');
  });

  it('fails open on missing or malformed config', () => {
    expect(versionGate('1.0.0', {})).toBe('ok');
    expect(versionGate('1.0.0', { minSupported: null, latest: '' })).toBe('ok');
    expect(versionGate('1.0.0', { minSupported: 'soon', latest: 'x' })).toBe('ok');
  });
});
