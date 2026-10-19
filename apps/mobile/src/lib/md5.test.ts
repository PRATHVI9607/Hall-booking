import { md5 } from './md5';

describe('md5', () => {
  it.each([
    ['', 'd41d8cd98f00b204e9800998ecf8427e'],
    ['abc', '900150983cd24fb0d6963f7d28e17f72'],
    ['message digest', 'f96b697d7cb7938d525a2f31aaf161d0'],
    [
      '12345678901234567890123456789012345678901234567890123456789012345678901234567890',
      '57edf4a22be3c955ac49da2e2107b67a',
    ],
  ])('md5(%j) matches RFC 1321', (input, hex) => {
    expect(md5(input)).toBe(hex);
  });

  it('matches Postgres md5() of a review id', () => {
    // select md5('7a1c3f52-1d1e-4a52-9a5e-0c3b1f9e2d11');
    expect(md5('7a1c3f52-1d1e-4a52-9a5e-0c3b1f9e2d11')).toBe('7d9c13b20d912c81162cfe1a76dd9572');
  });
});
