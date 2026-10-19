import { isShortMapsLink, parseMapsLink } from './maps-link';

describe('parseMapsLink', () => {
  it.each([
    // Place page: the pin (!3d!4d) wins over the viewport centre (@).
    [
      'https://www.google.com/maps/place/Town+Hall/@12.9700000,77.5900000,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d12.9715987!4d77.5945627!16s%2Fg%2F11',
      { lat: 12.9715987, lng: 77.5945627 },
    ],
    [
      'https://www.google.com/maps/@12.9141417,74.8559568,15z',
      { lat: 12.9141417, lng: 74.8559568 },
    ],
    ['https://maps.google.com/?q=12.871,74.842', { lat: 12.871, lng: 74.842 }],
    ['https://www.google.com/maps?q=12.871%2C74.842&z=17', { lat: 12.871, lng: 74.842 }],
    [
      'https://www.google.com/maps/search/?api=1&query=13.3409,74.7421',
      { lat: 13.3409, lng: 74.7421 },
    ],
    [
      'https://www.google.com/maps/dir/?api=1&destination=-33.8688,151.2093',
      { lat: -33.8688, lng: 151.2093 },
    ],
    ['https://maps.google.co.in/maps?ll=12.3,76.6&z=14', { lat: 12.3, lng: 76.6 }],
    ['geo:12.9716,77.5946?q=12.9716,77.5946(Hall)', { lat: 12.9716, lng: 77.5946 }],
    ['12.9716, 77.5946', { lat: 12.9716, lng: 77.5946 }],
    ['  13.0827,80.2707  ', { lat: 13.0827, lng: 80.2707 }],
  ])('reads %s', (url, expected) => {
    expect(parseMapsLink(url)).toEqual(expected);
  });

  it.each([
    'https://maps.app.goo.gl/AbCdEf123',
    'https://www.google.com/maps/place/Town+Hall,+Mangaluru',
    'https://www.google.com/maps?q=Town+Hall+Mangaluru',
    '99.1, 12.0',
    '12.0, 190.5',
    '0,0',
    'not a link',
  ])('finds nothing in %s', (url) => {
    expect(parseMapsLink(url)).toBeNull();
  });

  it('spots short links that need resolving', () => {
    expect(isShortMapsLink('https://maps.app.goo.gl/AbCdEf123')).toBe(true);
    expect(isShortMapsLink('https://goo.gl/maps/xyz')).toBe(true);
    expect(isShortMapsLink('https://www.google.com/maps/@12,74,15z')).toBe(false);
  });
});
