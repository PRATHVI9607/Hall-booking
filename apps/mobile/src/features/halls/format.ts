import { formatWallClock } from '@mantapa/shared';

import i18n from '@/i18n';

import type { HallRow } from './types';

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/** ISO weekdays → "Every day", "Mon–Fri", "Sat, Sun", "Mon, Wed, Fri". */
export function formatWeekdays(days: number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const name = (d: number) => i18n.t(`weekday.${DAY_KEYS[d - 1]}`);
  if (sorted.length === 7) return i18n.t('weekday.everyDay');
  const consecutive = sorted.every((d, i) => i === 0 || d === sorted[i - 1]! + 1);
  if (consecutive && sorted.length >= 3) return `${name(sorted[0]!)}–${name(sorted.at(-1)!)}`;
  return sorted.map(name).join(', ');
}

/** "6:00 pm – 11:00 pm" from slot rule wall-clock times. */
export function formatClockRange(start: string, end: string): string {
  return `${formatWallClock(start)} – ${formatWallClock(end)}`;
}

type Contact = Pick<HallRow, 'name' | 'maps_url' | 'lat' | 'lng' | 'address' | 'locality' | 'city'>;

/** Open-in-Maps deep link: the manager's link, else coordinates, else an address search. */
const SAFE_MAPS_URL = /^(https?:\/\/\S+|geo:-?\d\S*)$/i;

export function mapsLink(hall: Contact): string {
  // Only web links and geo: pins are opened (the database enforces the same rule).
  if (hall.maps_url && SAFE_MAPS_URL.test(hall.maps_url)) return hall.maps_url;
  if (hall.lat != null && hall.lng != null) {
    return `geo:${hall.lat},${hall.lng}?q=${hall.lat},${hall.lng}(${encodeURIComponent(hall.name)})`;
  }
  const query = [hall.name, hall.address, hall.locality, hall.city].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** wa.me needs the number with country code and no "+"; 10-digit numbers are Indian. */
export function whatsappLink(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '');
  const intl = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}
