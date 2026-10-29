/**
 * "Eventora" brand design tokens (sampled from the logo) (PRD §13). Mirrors tailwind.config.js and global.css for code
 * that cannot use class names (Reanimated, SVG). src/theme/tokens.test.ts keeps them in sync.
 * `highlight` (orange) is for small accents and badges only, never text. src/theme/contrast.test.ts
 * checks every text pair >= 4.5:1.
 */
export const colors = {
  light: {
    bg: '#F6F7FD',
    surface: '#FFFFFF',
    'surface-2': '#ECEFFA',
    ink: '#0A1650',
    'ink-muted': '#515985',
    line: '#DDE1F2',
    accent: '#3238C8',
    'accent-ink': '#FFFFFF',
    highlight: '#F58A0B',
    info: '#0B6E86',
    warn: '#8F5700',
    danger: '#B3261E',
    booked: '#9AA0BC',
  },
  dark: {
    bg: '#0B1030',
    surface: '#131A40',
    'surface-2': '#1B2350',
    ink: '#E8EBFA',
    'ink-muted': '#A3AAD0',
    line: '#29326A',
    accent: '#97A3FF',
    'accent-ink': '#0B1030',
    highlight: '#FFA040',
    info: '#6FD3E6',
    warn: '#F0BC62',
    danger: '#FF9086',
    booked: '#46507F',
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
