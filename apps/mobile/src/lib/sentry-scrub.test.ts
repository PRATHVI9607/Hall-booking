import { scrubEvent, scrubText } from './sentry-scrub';

describe('Sentry scrubbing', () => {
  it('masks emails, UPI IDs, phones and UTRs', () => {
    expect(scrubText('UTR 1234 5678 9012 from asha.rao@okhdfc, call +91 98450 12345')).toBe(
      'UTR [redacted] from [redacted], call [redacted]',
    );
    expect(scrubText('mail priya@example.com')).toBe('mail [redacted]');
    expect(scrubText('booking MNT-7KQ2-9F, 3 retries')).toBe('booking MNT-7KQ2-9F, 3 retries');
  });

  it('drops user details and request bodies, scrubs nested strings', () => {
    const event = scrubEvent({
      message: 'submit failed for 123456789012',
      user: { id: 'u1', email: 'a@b.co', username: 'Asha', ip_address: '1.2.3.4' },
      request: { url: 'https://x/rest', data: '{"p_utr":"123456789012"}', cookies: 'sb=1' },
      breadcrumbs: [{ message: 'pay to suresh@ybl', data: { phone: '9845012345' } }],
    });
    expect(event).toEqual({
      message: 'submit failed for [redacted]',
      user: { id: 'u1' },
      request: { url: 'https://x/rest' },
      breadcrumbs: [{ message: 'pay to [redacted]', data: { phone: '[redacted]' } }],
    });
  });
});
