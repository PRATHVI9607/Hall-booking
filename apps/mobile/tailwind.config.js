// Eventora brand (PRD §13). Values mirror src/theme/tokens.ts; tokens.test.ts checks they match.
const token = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;
const names = [
  'bg',
  'surface',
  'surface-2',
  'ink',
  'ink-muted',
  'line',
  'accent',
  'accent-ink',
  'highlight',
  'info',
  'warn',
  'danger',
  'booked',
];

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      ...Object.fromEntries(names.map((name) => [name, token(name)])),
    },
    fontSize: {
      display: ['28px', { lineHeight: '35px' }],
      title: ['22px', { lineHeight: '27.5px' }],
      heading: ['18px', { lineHeight: '22.5px' }],
      body: ['16px', { lineHeight: '22.4px' }],
      secondary: ['14px', { lineHeight: '19.6px' }],
      caption: ['12px', { lineHeight: '16.8px' }],
    },
    extend: {
      // In extend: NativeWind's preset sets fontFamily.sans in extend too, and would win over
      // a top-level theme.fontFamily (text silently rendered in the system font).
      fontFamily: {
        sans: ['Figtree'],
      },
      borderRadius: {
        sheet: '24px',
        card: '16px',
        input: '12px',
        badge: '8px',
      },
      spacing: {
        gutter: '16px',
        section: '24px',
      },
    },
  },
  plugins: [],
};
