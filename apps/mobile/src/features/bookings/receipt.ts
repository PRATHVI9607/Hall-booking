import { formatDate, formatINR, formatTime, formatTimeRange } from '@mantapa/shared';

import { RECEIPT_LOGO } from './receipt-logo';
import type { BookingDetail } from './types';

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!,
  );

const row = (label: string, value: string, strong = false) =>
  `<tr${strong ? ' class="strong"' : ''}><td>${esc(label)}</td><td class="amt">${esc(value)}</td></tr>`;

/**
 * Printable receipt (expo-print → PDF). Amounts come from the booking's immutable price
 * snapshot and payments the hall confirmed; Indian money and hall-timezone dates throughout.
 */
export function receiptHtml(b: BookingDetail, generatedAt: Date = new Date()): string {
  const tz = b.hall?.timezone ?? 'Asia/Kolkata';
  const q = b.price_snapshot;
  const paid = b.payments.filter((p) => p.status === 'confirmed');
  const paidTotal = paid.reduce((sum, p) => sum + p.amount_paise, 0);
  const lines = [
    ...q.items.map((i) => row(i.label, formatINR(i.amount))),
    q.discount > 0 ? row('Discount', formatINR(-q.discount)) : '',
    q.tax.amount > 0 ? row(`Tax (${Number(q.tax.percent)}%)`, formatINR(q.tax.amount)) : '',
    row('Total', formatINR(q.total), true),
  ].join('');
  const payments = paid
    .map((p) =>
      row(
        `Advance paid ${formatDate(p.reviewed_at ?? p.created_at, tz)}, ${formatTime(p.reviewed_at ?? p.created_at, tz)} (${p.method === 'cash' ? 'cash' : 'UPI'}${p.utr ? `, UTR ${p.utr}` : ''})`,
        formatINR(p.amount_paise),
      ),
    )
    .join('');
  const due = b.total_paise - paidTotal;
  const address = [b.hall?.address, b.hall?.locality, b.hall?.city].filter(Boolean).join(', ');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
body{font-family:sans-serif;color:#0A1650;margin:32px;font-size:13px}
h1{font-size:20px;margin:0 0 4px}.brand{display:flex;align-items:center;gap:10px}.brand img{height:40px}h2{font-size:14px;margin:24px 0 8px}
.muted{color:#515985}table{width:100%;border-collapse:collapse}
td{padding:6px 0;border-bottom:1px solid #DDE1F2}.amt{text-align:right;font-variant-numeric:tabular-nums}
.strong td{font-weight:600}
</style></head><body>
<div class="brand"><img src="${RECEIPT_LOGO}" alt=""><h1>Eventora booking receipt</h1></div>
<div class="muted">Booking ID ${esc(b.code)} · Generated ${esc(formatDate(generatedAt, tz))}</div>
<h2>${esc(b.hall?.name ?? '')}</h2>
<div>${esc(address)}</div>
<div>${esc(formatDate(b.starts_at, tz))}, ${esc(formatTimeRange(b.starts_at, b.ends_at, tz))}</div>
<div class="muted">${esc(b.event_type)} · ${b.guest_count} guests · ${esc(b.contact_name)}</div>
<h2>Price</h2><table>${lines}</table>
<h2>Payments</h2><table>${payments || row('No payments yet', formatINR(0))}${row('Paid', formatINR(paidTotal), true)}${row(due > 0 ? 'Still to pay' : 'Balance', formatINR(Math.max(0, due)), true)}</table>
${due > 0 ? '<p class="muted">The balance is paid at the hall.</p>' : ''}
${q.deposit.amount > 0 && q.deposit.collect !== 'none' ? `<p class="muted">Refundable deposit of ${esc(formatINR(q.deposit.amount))} is collected at the hall.</p>` : ''}
</body></html>`;
}
