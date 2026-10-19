import '@/i18n';
import en from '@/i18n/en.json';

import { changedConfig, configSchema, configValues, type ConfigValues } from './config';

const valid: ConfigValues = {
  min_supported_version: '0.1.0',
  latest_version: '0.2.0',
  latest_apk_url: 'https://github.com/x/releases/download/v0.2.0/mantapa.apk',
  maintenance_banner: '',
  show_all_reviews: false,
};

const errors = (v: ConfigValues) => {
  const r = configSchema.safeParse(v);
  return Object.fromEntries((r.error?.issues ?? []).map((i) => [i.path.join('.'), i.message]));
};

describe('app config form', () => {
  it('accepts a valid config', () => {
    expect(errors(valid)).toEqual({});
  });

  it('checks versions and the APK link like the RPC does', () => {
    expect(errors({ ...valid, min_supported_version: '1.0' })).toEqual({
      min_supported_version: en.validation.semver,
    });
    expect(errors({ ...valid, latest_apk_url: 'http://insecure.example/app.apk' })).toEqual({
      latest_apk_url: en.validation.httpsUrl,
    });
    expect(errors({ ...valid, latest_apk_url: '' })).toEqual({});
  });

  it('never lets the latest version fall below the minimum supported one', () => {
    expect(errors({ ...valid, min_supported_version: '0.3.0' })).toEqual({
      latest_version: en.validation.latestBelowMin,
    });
  });

  it('reads stored JSON and writes only what changed', () => {
    const before = configValues({
      min_supported_version: '0.1.0',
      latest_version: '0.2.0',
      latest_apk_url: valid.latest_apk_url,
      maintenance_banner: null,
    });
    expect(before).toEqual(valid);
    expect(
      changedConfig(before, {
        ...before,
        maintenance_banner: '  Back at 6 pm  ',
      }),
    ).toEqual([['maintenance_banner', 'Back at 6 pm']]);
  });
});
