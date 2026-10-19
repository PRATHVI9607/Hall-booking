/**
 * "Monsoon Calm" design tokens (PRD §13). Mirrors tailwind.config.js and global.css for code
 * that cannot use class names (Reanimated, SVG). src/theme/tokens.test.ts keeps them in sync.
 * Light `info` and `warn` are a shade darker than the PRD table so text on bg/surface/surface-2
 * meets 4.5:1 (PRD §13.1); src/theme/contrast.test.ts checks every text pair.
 */
export const colors = {
  light: {
    bg: '#F4F6F5',
    surface: '#FFFFFF',
    'surface-2': '#EAEFEC',
    ink: '#15201C',
    'ink-muted': '#5C6964',
    line: '#DCE3DF',
    accent: '#2E6A55',
    'accent-ink': '#FFFFFF',
    info: '#586B9E',
    warn: '#976010',
    danger: '#B3412F',
    booked: '#9AA6A1',
  },
  dark: {
    bg: '#0E1412',
    surface: '#161D1A',
    'surface-2': '#1E2723',
    ink: '#E7EEEA',
    'ink-muted': '#9AA8A2',
    line: '#26302C',
    accent: '#7CC4A4',
    'accent-ink': '#0E1412',
    info: '#9DB0E0',
    warn: '#E3B46A',
    danger: '#F08B78',
    booked: '#4A5651',
  },
} as const;

export type ColorToken = keyof typeof colors.light;

/** Radius by hierarchy, in dp. */
export const radius = { sheet: 24, card: 16, input: 12, badge: 8 } as const;

/** 4-pt grid; named layout gaps in dp. */
export const spacing = { gutter: 16, section: 24 } as const;

/** Type scale in pt: [fontSize, lineHeight]. Headings 1.25, body 1.4. */
export const fontSize = {
  display: [28, 35],
  title: [22, 27.5],
  heading: [18, 22.5],
  body: [16, 22.4],
  secondary: [14, 19.6],
  caption: [12, 16.8],
} as const;

export const fontFamily = 'Figtree';

export const motion = { durationMs: 200, pressScale: 0.98 } as const;
