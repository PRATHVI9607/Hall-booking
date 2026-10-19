import { readFileSync } from 'node:fs';

import { legalDocs } from './content.generated';
import { inlineParts, parseLegal } from './parse';

const source = (name: string) =>
  readFileSync(`${__dirname}/../../../../../docs/legal/${name}.md`, 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();

describe('legal content', () => {
  it('generated bundle is in sync with docs/legal (run pnpm --filter mobile gen:legal)', () => {
    expect(legalDocs.terms).toBe(source('terms-of-use'));
    expect(legalDocs.privacy).toBe(source('privacy-policy'));
  });

  it('strips the draft comment but keeps [PLACEHOLDERS] visible', () => {
    for (const doc of [legalDocs.terms, legalDocs.privacy]) {
      expect(doc).not.toContain('<!--');
      expect(doc).not.toContain('NOT LEGAL ADVICE');
      expect(doc).toMatch(/\[[A-Z][A-Z ]+\]/);
    }
  });
});

describe('parseLegal', () => {
  it('parses headings, paragraphs and lists; skips the H1', () => {
    const md =
      '# Title\n\n**Effective:** [DATE]\n\n## 1. One\n\n- a\n- b\n\n1. x\n2. y\n\n### Sub\n\nText.';
    expect(parseLegal(md)).toEqual([
      { type: 'paragraph', text: '**Effective:** [DATE]' },
      { type: 'heading', level: 2, text: '1. One' },
      { type: 'list', ordered: false, items: ['a', 'b'] },
      { type: 'list', ordered: true, items: ['x', 'y'] },
      { type: 'heading', level: 3, text: 'Sub' },
      { type: 'paragraph', text: 'Text.' },
    ]);
  });

  it('parses both real documents without dropping text', () => {
    for (const doc of [legalDocs.terms, legalDocs.privacy]) {
      const blocks = parseLegal(doc);
      expect(blocks.length).toBeGreaterThan(20);
      expect(blocks.some((b) => b.type === 'list')).toBe(true);
    }
  });
});

describe('inlineParts', () => {
  it('splits bold and unwraps links', () => {
    expect(inlineParts('See [Privacy](./p.md) and **this** now')).toEqual([
      { text: 'See Privacy and ', bold: false },
      { text: 'this', bold: true },
      { text: ' now', bold: false },
    ]);
  });
});
