import type { BookingStatus, HallStatus } from '@mantapa/shared';
import type { LucideIcon } from 'lucide-react-native';
import Ban from 'lucide-react-native/icons/ban';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import CircleX from 'lucide-react-native/icons/circle-x';
import Clock from 'lucide-react-native/icons/clock';
import FilePen from 'lucide-react-native/icons/file-pen';
import Hourglass from 'lucide-react-native/icons/hourglass';
import Wallet from 'lucide-react-native/icons/wallet';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useColors } from '@/theme/hooks';

import { Text } from './text';

type Tone = 'accent' | 'info' | 'warn' | 'danger' | 'muted';
type Look = { icon: LucideIcon; tone: Tone };

/** Icon + label for every status; color is never the only signal (PRD §13.1, §13.6). */
export const BOOKING_LOOK: Record<BookingStatus, Look> = {
  held: { icon: Hourglass, tone: 'warn' },
  pending_approval: { icon: Clock, tone: 'info' },
  awaiting_payment: { icon: Wallet, tone: 'warn' },
  payment_submitted: { icon: Hourglass, tone: 'info' },
  confirmed: { icon: CircleCheck, tone: 'accent' },
  completed: { icon: CircleCheck, tone: 'muted' },
  cancelled: { icon: CircleX, tone: 'danger' },
  expired: { icon: Clock, tone: 'muted' },
  rejected: { icon: Ban, tone: 'danger' },
};

export const HALL_LOOK: Record<HallStatus, Look> = {
  draft: { icon: FilePen, tone: 'muted' },
  pending_review: { icon: Clock, tone: 'info' },
  active: { icon: CircleCheck, tone: 'accent' },
  suspended: { icon: Ban, tone: 'danger' },
  rejected: { icon: CircleX, tone: 'danger' },
};

const color = {
  accent: 'accent',
  info: 'info',
  warn: 'warn',
  danger: 'danger',
  muted: 'ink-muted',
} as const;
// Tinted fill + ink label: the tone color goes on the icon and background, so the label keeps
// full ink contrast on the tint.
const fill: Record<Tone, string> = {
  accent: 'bg-accent/10',
  info: 'bg-info/10',
  warn: 'bg-warn/10',
  danger: 'bg-danger/10',
  muted: 'bg-surface-2',
};

type BadgeProps = { kind: 'booking'; status: BookingStatus } | { kind: 'hall'; status: HallStatus };

export function Badge({ kind, status }: BadgeProps) {
  const { t } = useTranslation();
  const c = useColors();
  const { icon: Icon, tone } =
    kind === 'booking' ? BOOKING_LOOK[status as BookingStatus] : HALL_LOOK[status as HallStatus];
  const label = t(`status.${kind}.${status}` as 'status.booking.held');
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      className={`flex-row items-center gap-1 self-start rounded-badge px-2 py-1 ${fill[tone]}`}
    >
      <Icon color={c[color[tone]]} size={14} />
      <Text variant="caption" className="font-semibold">
        {label}
      </Text>
    </View>
  );
}
