const stamp = (iso: string) =>
  new Date(iso)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

/** Google Calendar "add event" link (no calendar permission or extra native module needed). */
export function calendarLink(e: {
  title: string;
  startsAt: string;
  endsAt: string;
  location?: string;
  details?: string;
}): string {
  const params = [
    ['action', 'TEMPLATE'],
    ['text', e.title],
    ['dates', `${stamp(e.startsAt)}/${stamp(e.endsAt)}`],
    ['location', e.location ?? ''],
    ['details', e.details ?? ''],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
    .join('&');
  return `https://calendar.google.com/calendar/render?${params}`;
}
