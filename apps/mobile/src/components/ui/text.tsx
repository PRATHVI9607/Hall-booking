import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

const variants = {
  display: 'text-display font-semibold',
  title: 'text-title font-semibold',
  heading: 'text-heading font-semibold',
  body: 'text-body',
  secondary: 'text-secondary',
  caption: 'text-caption',
} as const;

const tones = {
  ink: 'text-ink',
  muted: 'text-ink-muted',
  accent: 'text-accent',
  'accent-ink': 'text-accent-ink',
  info: 'text-info',
  warn: 'text-warn',
  danger: 'text-danger',
  /** On dark overlays (photo counters). */
  inverse: 'text-bg',
} as const;

export type TextTone = keyof typeof tones;

export type TextProps = RNTextProps & {
  variant?: keyof typeof variants;
  tone?: TextTone;
  /** Extra classes (weight, alignment). Size and color go through `variant` and `tone`. */
  className?: string;
};

/** App text: Figtree, type scale, font scaling capped at 1.3× (PRD §13.2). */
export function Text({ variant = 'body', tone = 'ink', className = '', ...props }: TextProps) {
  return (
    <RNText
      maxFontSizeMultiplier={1.3}
      className={`font-sans ${variants[variant]} ${tones[tone]} ${className}`}
      {...props}
    />
  );
}
