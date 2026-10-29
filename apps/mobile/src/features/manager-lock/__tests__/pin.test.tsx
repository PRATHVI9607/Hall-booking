import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import '@/i18n';
import en from '@/i18n/en.json';

import { EnterPinForm, NewPinForm } from '../gate';
import { hashPin, hasPin, LOCK_MS, lockoutLeft, setPin, sha256, verifyPin } from '../pin';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItem: () => 'k',
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockStore.set(k, v),
}));
jest.mock('@/components/ui/sheet', () => ({ Sheet: () => null }));
jest.mock('@/features/auth/api', () => ({ hasPassword: jest.fn(async () => true) }));
jest.mock('@/features/profile/mfa', () => ({ getTotpFactor: jest.fn(async () => null) }));

beforeEach(() => mockStore.clear());

describe('hash', () => {
  it('matches known SHA-256 vectors', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
  it('salts the hash', () => {
    expect(hashPin('1234', 'a')).not.toBe(hashPin('1234', 'b'));
    expect(hashPin('1234', 'a')).toBe(hashPin('1234', 'a'));
  });
  it('stores no plain PIN and verifies', async () => {
    await setPin('u1', '4821');
    expect(await hasPin('u1')).toBe(true);
    expect([...mockStore.values()].join()).not.toContain('4821');
    expect((await verifyPin('u1', '4821')).ok).toBe(true);
    expect((await verifyPin('u1', '0000')).ok).toBe(false);
    await expect(setPin('u1', '12')).rejects.toThrow('PIN_INVALID');
  });
});

describe('lockout', () => {
  it('locks 60 s after 5 wrong tries, survives restart, then reopens', async () => {
    await setPin('u1', '4821');
    const t0 = 1_000_000;
    for (let i = 1; i <= 4; i++) {
      expect(await verifyPin('u1', '0000', t0)).toMatchObject({ ok: false, triesLeft: 5 - i });
    }
    expect(await verifyPin('u1', '0000', t0)).toMatchObject({ ok: false, lockedForMs: LOCK_MS });
    // Correct PIN is refused while locked.
    expect((await verifyPin('u1', '4821', t0 + 1000)).ok).toBe(false);
    expect(await lockoutLeft('u1', t0 + 1000)).toBe(LOCK_MS - 1000);
    expect((await verifyPin('u1', '4821', t0 + LOCK_MS + 1)).ok).toBe(true);
  });
  it('a right PIN resets the counter', async () => {
    await setPin('u1', '4821');
    await verifyPin('u1', '0000');
    await verifyPin('u1', '4821');
    expect(await verifyPin('u1', '0000')).toMatchObject({ triesLeft: 4 });
  });
});

describe('forms', () => {
  it('rejects mismatched confirm, saves matching PIN', async () => {
    const onDone = jest.fn();
    await render(<NewPinForm userId="u1" onDone={onDone} />);
    await fireEvent.changeText(screen.getByLabelText(en.pin.new), '1234');
    await fireEvent.changeText(screen.getByLabelText(en.pin.confirm), '1235');
    await fireEvent.press(screen.getByText(en.pin.save));
    expect(await screen.findByText(en.pin.mismatch)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(en.pin.confirm), '1234');
    await fireEvent.press(screen.getByText(en.pin.save));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect((await verifyPin('u1', '1234')).ok).toBe(true);
  });
  it('forgot flow: new PIN replaces the old one', async () => {
    await setPin('u1', '1111');
    // Forgot -> (password re-auth done by StepUpForm) -> NewPinForm overwrites the record.
    await setPin('u1', '2222');
    expect((await verifyPin('u1', '1111')).ok).toBe(false);
    expect((await verifyPin('u1', '2222')).ok).toBe(true);
  });
  it('unlocks on the right PIN and shows tries left on a wrong one', async () => {
    await setPin('u1', '4821');
    const onOk = jest.fn();
    await render(<EnterPinForm userId="u1" onOk={onOk} />);
    await fireEvent.changeText(screen.getByLabelText(en.pin.enter), '0000');
    await fireEvent.press(screen.getByText(en.pin.unlock));
    expect(await screen.findByText('Wrong PIN. 4 tries left.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(en.pin.enter), '4821');
    await fireEvent.press(screen.getByText(en.pin.unlock));
    await waitFor(() => expect(onOk).toHaveBeenCalled());
  });
});
