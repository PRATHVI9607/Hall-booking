import { BOOKING } from './fixtures';
import { receiptHtml } from './receipt';

describe('receiptHtml', () => {
  const html = receiptHtml(BOOKING, new Date('2026-10-18T10:10:00Z'));

  it('uses Indian money and hall-timezone dates', () => {
    expect(html).toContain('₹26,500');
    expect(html).toContain('₹25,000');
    expect(html).toContain('Advance paid Sun, 18 Oct 2026, 3:35 pm (UPI, UTR 123456789012)');
    expect(html).toContain('The balance is paid at the hall.');
    expect(html).toContain('₹7,950');
    expect(html).toContain('₹18,550');
    expect(html).toContain('Sat, 14 Nov 2026, 6:00 pm – 11:00 pm');
    expect(html).toContain('MNT-7KQ2-9F');
  });

  it('escapes user text', () => {
    expect(html).toContain('Asha &lt;Rao&gt;');
    expect(html).not.toContain('<Rao>');
  });
});
