import '@/i18n';

import { formatClockRange, formatWeekdays, mapsLink, whatsappLink } from './format';

describe('hall formatting', () => {
  it('formats weekdays', () => {
    expect(formatWeekdays([1, 2, 3, 4, 5, 6, 7])).toBe('Every day');
    expect(formatWeekdays([1, 2, 3, 4, 5])).toBe('Mon–Fri');
    expect(formatWeekdays([7, 6])).toBe('Sat, Sun');
    expect(formatWeekdays([1, 3, 5])).toBe('Mon, Wed, Fri');
  });

  it('formats slot times', () => {
    expect(formatClockRange('18:00:00', '23:00:00')).toBe('6:00 pm – 11:00 pm');
  });

  it('builds map and WhatsApp links', () => {
    const base = {
      name: 'Sri Krishna Hall',
      maps_url: null,
      address: '12 Car St',
      locality: null,
      city: 'Udupi',
    };
    expect(mapsLink({ ...base, lat: 13.34, lng: 74.74 })).toBe(
      'geo:13.34,74.74?q=13.34,74.74(Sri%20Krishna%20Hall)',
    );
    expect(mapsLink({ ...base, lat: null, lng: null })).toBe(
      'https://www.google.com/maps/search/?api=1&query=Sri%20Krishna%20Hall%2C%2012%20Car%20St%2C%20Udupi',
    );
    expect(mapsLink({ ...base, maps_url: 'https://maps.app.goo.gl/x', lat: 1, lng: 2 })).toBe(
      'https://maps.app.goo.gl/x',
    );
    // A hostile maps_url (other app schemes) is never opened: fall back to the pin.
    for (const evil of [
      'upi://pay?pa=thief@okaxis&am=5000',
      'intent://x#Intent;end',
      'mantapa://account/delete',
      'javascript:alert(1)',
    ]) {
      expect(mapsLink({ ...base, maps_url: evil, lat: 1, lng: 2 })).toBe(
        'geo:1,2?q=1,2(Sri%20Krishna%20Hall)',
      );
    }
    expect(whatsappLink('+91 94480 11111', 'Hi')).toBe('https://wa.me/919448011111?text=Hi');
    expect(whatsappLink('9448011111', 'Hi')).toBe('https://wa.me/919448011111?text=Hi');
  });
});
