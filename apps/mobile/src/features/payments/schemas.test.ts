import en from '@/i18n/en.json';

import { proofSchema } from './schemas';

const shot = { uri: 'file:///shot.png', width: 1080, height: 2400 };

describe('payment proof form', () => {
  it('normalises the UTR and keeps the screenshot', () => {
    expect(proofSchema.parse({ utr: ' 1234 5678 9012 ', screenshot: shot })).toEqual({
      utr: '123456789012',
      screenshot: shot,
    });
  });

  it('needs 12 digits and a screenshot', () => {
    const r = proofSchema.safeParse({ utr: '12345', screenshot: null });
    expect(r.success).toBe(false);
    const messages = Object.fromEntries(
      (r.error?.issues ?? []).map((i) => [i.path.join('.'), i.message]),
    );
    expect(messages).toEqual({ utr: en.validation.utr, screenshot: en.validation.screenshot });
  });
});
