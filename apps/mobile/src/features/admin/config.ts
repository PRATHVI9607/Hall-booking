import { compareSemver } from '@mantapa/shared';
import { z } from 'zod';

import i18n from '@/i18n';

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);
const SEMVER = /^\d+\.\d+\.\d+$/;

/**
 * App config form (PRD §4.4). Mirrors admin_upsert_config's checks so mistakes show inline;
 * the RPC re-validates every value.
 */
export const configSchema = z
  .object({
    min_supported_version: z.string().trim().regex(SEMVER, t('validation.semver')),
    latest_version: z.string().trim().regex(SEMVER, t('validation.semver')),
    latest_apk_url: z
      .string()
      .trim()
      .refine((v) => v === '' || /^https:\/\/\S+$/.test(v), t('validation.httpsUrl')),
    maintenance_banner: z
      .string()
      .trim()
      .max(300, t('validation.tooLong', { max: 300 })),
    show_all_reviews: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (
      SEMVER.test(v.min_supported_version) &&
      SEMVER.test(v.latest_version) &&
      compareSemver(v.latest_version, v.min_supported_version) < 0
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['latest_version'],
        message: t('validation.latestBelowMin'),
      });
    }
  });
export type ConfigValues = z.input<typeof configSchema>;
export type ConfigKey = keyof ConfigValues;

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function configValues(raw: Record<string, unknown>): ConfigValues {
  return {
    min_supported_version: str(raw.min_supported_version),
    latest_version: str(raw.latest_version),
    latest_apk_url: str(raw.latest_apk_url),
    maintenance_banner: str(raw.maintenance_banner),
    show_all_reviews: raw.show_all_reviews === true,
  };
}

/** JSON value per key as admin_upsert_config expects (empty banner = null = no banner). */
export function configJson(v: ConfigValues): Record<ConfigKey, unknown> {
  return {
    min_supported_version: v.min_supported_version.trim(),
    latest_version: v.latest_version.trim(),
    latest_apk_url: v.latest_apk_url.trim(),
    maintenance_banner: v.maintenance_banner.trim() || null,
    show_all_reviews: v.show_all_reviews,
  };
}

/** Only the keys that changed, so each save writes (and audits) just those. */
export function changedConfig(before: ConfigValues, after: ConfigValues): [ConfigKey, unknown][] {
  const a = configJson(before);
  const b = configJson(after);
  return (Object.keys(b) as ConfigKey[])
    .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .map((k) => [k, b[k]]);
}
