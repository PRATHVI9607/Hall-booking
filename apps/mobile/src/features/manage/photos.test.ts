import { fitWithin, move, resizePlan } from './photos';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('photo resize plan', () => {
  it('caps a 12 MP landscape photo at 1600 px and a 480 px thumb', () => {
    expect(resizePlan({ width: 4000, height: 3000 })).toEqual({
      full: { width: 1600, height: 1200 },
      thumb: { width: 480, height: 360 },
    });
  });

  it('caps the long side of portrait photos', () => {
    expect(resizePlan({ width: 3024, height: 4032 })).toEqual({
      full: { width: 1200, height: 1600 },
      thumb: { width: 360, height: 480 },
    });
  });

  it('never upscales small photos', () => {
    expect(resizePlan({ width: 800, height: 600 }).full).toEqual({ width: 800, height: 600 });
    expect(fitWithin({ width: 300, height: 200 }, 480)).toEqual({ width: 300, height: 200 });
  });

  it('reorders photos', () => {
    expect(move(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(move(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(move(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });
});
