import { passwordStrength } from './password-strength';

describe('passwordStrength', () => {
  it.each([
    ['', 0],
    ['abc1234', 0],
    ['aaaaaaaaaaaa', 1],
    ['password1234', 1],
    ['monsoonhall', 1],
    ['Monsoon-hall9', 3],
    ['monsoon hall udupi', 3],
    ['Monsoon-Hall-Udupi-9', 4],
  ] as const)('%j → %i', (pw, expected) => {
    expect(passwordStrength(pw)).toBe(expected);
  });
});
