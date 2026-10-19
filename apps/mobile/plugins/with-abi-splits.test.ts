import { addAbiSplits } from './with-abi-splits';

const gradle =
  'apply plugin: "com.android.application"\n\nandroid {\n    ndkVersion rootProject.ext.ndkVersion\n}\n';

describe('addAbiSplits', () => {
  it('adds release-only ABI splits inside the android block', () => {
    const out = addAbiSplits(gradle);
    expect(out).toMatch(/android \{\n\s+\/\/ mantapa: abi splits\n\s+splits \{/);
    expect(out).toContain('include "arm64-v8a", "armeabi-v7a"');
    expect(out).toContain('universalApk true');
  });

  it('is idempotent', () => {
    const once = addAbiSplits(gradle);
    expect(addAbiSplits(once)).toBe(once);
  });

  it('fails loudly when the android block is missing', () => {
    expect(() => addAbiSplits('dependencies {}')).toThrow('no android { block');
  });
});
