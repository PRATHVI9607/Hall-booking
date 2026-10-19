export type LatLng = { lat: number; lng: number };

const PAIR = String.raw`(-?\d{1,3}(?:\.\d+)?)\s*,\s*\+?(-?\d{1,3}(?:\.\d+)?)`;

function pair(lat: string | undefined, lng: string | undefined): LatLng | null {
  if (lat === undefined || lng === undefined) return null;
  const a = Number(lat);
  const b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) {
    return null;
  }
  if (a === 0 && b === 0) return null;
  return { lat: a, lng: b };
}

/**
 * Coordinates from a pasted Google Maps link or plain "lat, lng" (no Maps SDK, PRD §4.3).
 * Prefers the place pin (`!3d…!4d…`) over the map centre (`@lat,lng`). Short links
 * (maps.app.goo.gl) carry no coordinates: resolve them first with `resolveShortLink`.
 */
export function parseMapsLink(input: string): LatLng | null {
  const text = input.trim();
  let decoded = text;
  try {
    decoded = decodeURIComponent(text);
  } catch {
    // Malformed escape: parse the raw text.
  }

  const pin = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(decoded);
  if (pin) return pair(pin[1], pin[2]);

  const query = new RegExp(
    String.raw`[?&](?:q|query|ll|sll|destination|daddr|center)=(?:loc:)?${PAIR}`,
  ).exec(decoded);
  if (query) return pair(query[1], query[2]);

  const geo = new RegExp(String.raw`^geo:${PAIR}`).exec(decoded);
  if (geo) return pair(geo[1], geo[2]);

  const at = new RegExp(String.raw`/@${PAIR}`).exec(decoded);
  if (at) return pair(at[1], at[2]);

  const plain = new RegExp(String.raw`^${PAIR}$`).exec(decoded);
  if (plain) return pair(plain[1], plain[2]);

  return null;
}

export function isShortMapsLink(input: string): boolean {
  return /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)\//i.test(input.trim());
}

/** Follows a short link's redirect to the full Maps URL (one GET, nothing stored). */
export async function resolveShortLink(url: string): Promise<string> {
  const res = await fetch(url.trim(), { method: 'GET' });
  return res.url || url;
}
