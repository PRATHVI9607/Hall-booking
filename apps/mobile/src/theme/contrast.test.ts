import { colors, type ColorToken } from './tokens';

// WCAG 2.x relative luminance and contrast ratio.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT: ColorToken[] = ['ink', 'ink-muted', 'accent', 'info', 'warn', 'danger'];
const BACKGROUNDS: ColorToken[] = ['bg', 'surface', 'surface-2'];
// Text drawn on a filled color (primary and danger buttons, selected chips/days).
const ON_FILL: [ColorToken, ColorToken][] = [
  ['accent-ink', 'accent'],
  ['accent-ink', 'danger'],
];

describe('text contrast ≥ 4.5:1 (PRD §13.1)', () => {
  const pairs = (['light', 'dark'] as const).flatMap((theme) => [
    ...TEXT.flatMap((fg) => BACKGROUNDS.map((bg) => [theme, fg, bg] as const)),
    ...ON_FILL.map(([fg, bg]) => [theme, fg, bg] as const),
  ]);

  it.each(pairs)('%s: %s on %s', (theme, fg, bg) => {
    expect(contrast(colors[theme][fg], colors[theme][bg])).toBeGreaterThanOrEqual(4.5);
  });

  it('computes the WCAG reference ratio', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });
});
