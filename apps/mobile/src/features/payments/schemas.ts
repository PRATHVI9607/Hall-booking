import { normalizeUtr } from '@mantapa/shared';
import { z } from 'zod';

import i18n from '@/i18n';

const t = (key: string) => i18n.t(key);

/** Picked screenshot (expo-image-picker asset), compressed on upload. */
const picked = z.object({ uri: z.string(), width: z.number(), height: z.number() });

/** "I paid" form: 12-digit UTR (spaces allowed while typing) + a screenshot. SQL re-checks both. */
export const proofSchema = z.object({
  utr: z
    .string()
    .transform(normalizeUtr)
    .pipe(z.string().regex(/^\d{12}$/, t('validation.utr'))),
  screenshot: picked.nullable().refine((v) => v !== null, t('validation.screenshot')),
});
export type ProofInput = z.input<typeof proofSchema>;
