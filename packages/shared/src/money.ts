/** All money is integer paise (PRD §5.5). Never floats for sums. */
export type Paise = number;

export function isPaise(value: unknown): value is Paise {
  return Number.isSafeInteger(value);
}

/**
 * Formats paise as Indian rupees with Indian digit grouping:
 * 12345000 → "₹1,23,450", 795050 → "₹7,950.50", -5000 → "-₹50".
 * Paise are shown only when non-zero.
 */
export function formatINR(paise: Paise): string {
  if (!isPaise(paise)) throw new RangeError(`formatINR expects integer paise, got ${paise}`);
  const abs = Math.abs(paise);
  const rupees = String(Math.trunc(abs / 100));
  const rest = abs % 100;
  const last3 = rupees.slice(-3);
  const head = rupees.slice(0, -3);
  const grouped = head ? `${head.replace(/\B(?=(\d{2})+$)/g, ',')},${last3}` : last3;
  const fraction = rest === 0 ? '' : `.${String(rest).padStart(2, '0')}`;
  return `${paise < 0 ? '-' : ''}₹${grouped}${fraction}`;
}
