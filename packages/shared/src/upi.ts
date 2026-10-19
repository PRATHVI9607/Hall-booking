import type { Paise } from './money.ts';

/** Paise as a UPI amount: rupees with exactly two decimals, no grouping ("7950.50"). */
export function upiAmount(paise: Paise): string {
  if (!Number.isSafeInteger(paise) || paise <= 0) {
    throw new RangeError(`upiAmount expects positive integer paise, got ${paise}`);
  }
  return `${Math.trunc(paise / 100)}.${String(paise % 100).padStart(2, '0')}`;
}

// '@' stays literal: it is valid in a query (RFC 3986 pchar) and some UPI apps do not decode %40.
const enc = (v: string) => encodeURIComponent(v).replace(/%40/g, '@');

/**
 * UPI deep link (NPCI linking spec) that opens the customer's UPI app with the payee, exact
 * amount and the booking code as the note: upi://pay?pa=&pn=&am=&cu=INR&tn=
 */
export function upiPayUrl(p: {
  upiId: string;
  payeeName: string;
  amountPaise: Paise;
  note: string;
}): string {
  return (
    `upi://pay?pa=${enc(p.upiId.trim())}&pn=${enc(p.payeeName.trim())}` +
    `&am=${upiAmount(p.amountPaise)}&cu=INR&tn=${enc(p.note)}`
  );
}
