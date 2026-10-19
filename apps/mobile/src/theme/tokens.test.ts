import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { colors, fontSize, radius, spacing } from './tokens';

const root = join(__dirname, '../..');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const tailwind = require(join(root, 'tailwind.config.js'));
const css = readFileSync(join(root, 'global.css'), 'utf8');

function cssVars(block: string): Record<string, string> {
  return Object.fromEntries(
    [...block.matchAll(/--color-([\w-]+):\s*([\d\s]+);/g)].map((m) => [m[1], m[2]!.trim()]),
  );
}

function toChannels(hex: string): string {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
}

describe('theme tokens stay in sync', () => {
  const [lightBlock, darkBlock] = css.split('@media (prefers-color-scheme: dark)');

  it.each([
    ['light', lightBlock!, colors.light],
    ['dark', darkBlock!, colors.dark],
  ] as const)('global.css %s colors match tokens.ts', (_, block, palette) => {
    const expected = Object.fromEntries(
      Object.entries(palette).map(([name, hex]) => [name, toChannels(hex)]),
    );
    expect(cssVars(block)).toEqual(expected);
  });

  it('tailwind.config.js exposes every color token and the scales', () => {
    const { theme } = tailwind;
    for (const name of Object.keys(colors.light)) expect(theme.colors[name]).toContain(name);
    for (const [name, px] of Object.entries(radius))
      expect(theme.extend.borderRadius[name]).toBe(`${px}px`);
    for (const [name, px] of Object.entries(spacing))
      expect(theme.extend.spacing[name]).toBe(`${px}px`);
    for (const [name, [size, lineHeight]] of Object.entries(fontSize))
      expect(theme.fontSize[name]).toEqual([`${size}px`, { lineHeight: `${lineHeight}px` }]);
  });
});
