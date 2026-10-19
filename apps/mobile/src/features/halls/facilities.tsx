import type { LucideIcon } from 'lucide-react-native';
import AirVent from 'lucide-react-native/icons/air-vent';
import ArrowUpDown from 'lucide-react-native/icons/arrow-up-down';
import BedDouble from 'lucide-react-native/icons/bed-double';
import Car from 'lucide-react-native/icons/car';
import Check from 'lucide-react-native/icons/check';
import DoorOpen from 'lucide-react-native/icons/door-open';
import Presentation from 'lucide-react-native/icons/presentation';
import Projector from 'lucide-react-native/icons/projector';
import Sofa from 'lucide-react-native/icons/sofa';
import Speaker from 'lucide-react-native/icons/speaker';
import Utensils from 'lucide-react-native/icons/utensils';
import Wifi from 'lucide-react-native/icons/wifi';
import Zap from 'lucide-react-native/icons/zap';

import i18n from '@/i18n';

/** Facility codes stored in halls.facilities, in the order the filter shows them. */
export const FACILITIES: Record<string, LucideIcon> = {
  parking: Car,
  ac: AirVent,
  stage: Presentation,
  dining_hall: Utensils,
  generator: Zap,
  bridal_room: DoorOpen,
  guest_rooms: BedDouble,
  lift: ArrowUpDown,
  sound_system: Speaker,
  projector: Projector,
  wifi: Wifi,
  lounge: Sofa,
};

export function facilityIcon(code: string): LucideIcon {
  return FACILITIES[code] ?? Check;
}

/** "bridal_room" → "Bridal room" when there's no copy for a new code. */
export function facilityLabel(code: string): string {
  const key = `facility.${code}`;
  if (i18n.exists(key)) return i18n.t(key);
  const words = code.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Common event types for the Explore filter (halls may allow others). */
export const EVENT_TYPES = [
  'Wedding',
  'Engagement',
  'Reception',
  'Birthday',
  'Naming ceremony',
  'Upanayana',
  'Religious',
  'Meeting',
  'Corporate',
  'Get-together',
];
