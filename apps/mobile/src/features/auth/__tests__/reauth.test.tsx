import { AuthApiError } from '@supabase/supabase-js';
import { fireEvent, render, screen } from '@testing-library/react-native';

import '@/i18n';
import en from '@/i18n/en.json';

import { changePassword, reauthenticate } from '../api';
import { StepUpForm } from '../step-up';

const mockCalls: string[] = [];
const mockAuth = {
  getSession: jest.fn(async () => ({
    data: { session: { user: { email: 'm@t.test', app_metadata: { providers: ['email'] } } } },
  })),
  signInWithPassword: jest.fn(async ({ password }: { password: string }) => {
    mockCalls.push('signIn');
    return {
      error: password === 'right' ? null : new AuthApiError('bad', 400, 'invalid_credentials'),
    };
  }),
  updateUser: jest.fn(async () => {
    mockCalls.push('updateUser');
    return { error: null };
  }),
  mfa: {
    getAuthenticatorAssuranceLevel: jest.fn(async () => ({
      data: { currentLevel: 'aal1', nextLevel: mockMfa.on ? 'aal2' : 'aal1' },
    })),
    listFactors: jest.fn(async () => ({
      data: { totp: mockMfa.on ? [{ id: 'f1', status: 'verified' }] : [] },
      error: null,
    })),
    challengeAndVerify: jest.fn(async ({ code }: { code: string }) => {
      mockCalls.push(`totp:${code}`);
      return { error: code === '123456' ? null : new Error('mfa_verification_failed') };
    }),
  },
};
const mockMfa = { on: false };
// Getter: jest.mock is hoisted above the const, so read it lazily.
jest.mock('@/lib/supabase', () => ({
  supabase: {
    get auth() {
      return mockAuth;
    },
  },
}));
jest.mock('@/features/profile/mfa', () => ({ getTotpFactor: async () => null }));
jest.mock('@/components/ui/sheet', () => ({ Sheet: () => null }));

beforeEach(() => {
  mockCalls.length = 0;
  mockMfa.on = false;
});

describe('reauthenticate / changePassword', () => {
  it('signs in again with the current password before changing it', async () => {
    await changePassword('right', 'n3w-Password', null);
    expect(mockAuth.signInWithPassword).toHaveBeenLastCalledWith({
      email: 'm@t.test',
      password: 'right',
    });
    expect(mockCalls).toEqual(['signIn', 'updateUser']);
  });

  it('never changes the password when the current one is wrong', async () => {
    await expect(changePassword('wrong', 'n3w-Password', null)).rejects.toThrow('bad');
    expect(mockCalls).toEqual(['signIn']);
  });

  it('requires and verifies the TOTP code when 2FA is on', async () => {
    mockMfa.on = true;
    await expect(changePassword('right', 'n3w-Password', null)).rejects.toThrow('MFA_REQUIRED');
    expect(mockCalls).toEqual(['signIn']);
    mockCalls.length = 0;
    await expect(reauthenticate({ password: 'right' }, '000000')).rejects.toThrow();
    mockCalls.length = 0;
    await changePassword('right', 'n3w-Password', '123456');
    expect(mockCalls).toEqual(['signIn', 'totp:123456', 'updateUser']);
  });
});

describe('StepUpForm', () => {
  it('asks for the password (and code when 2FA is on), then confirms', async () => {
    mockMfa.on = true;
    const onDone = jest.fn();
    await render(<StepUpForm usesPassword needsCode onDone={onDone} onCancel={jest.fn()} />);
    const confirm = screen.getByRole('button', { name: en.stepUp.confirm });
    await fireEvent.press(confirm);
    expect(mockCalls).toEqual([]); // disabled until both are filled
    await fireEvent.changeText(screen.getByLabelText(en.stepUp.password), 'right');
    await fireEvent.changeText(screen.getByLabelText(en.stepUp.code), '12 34 56');
    await fireEvent.press(confirm);
    expect(mockCalls).toEqual(['signIn', 'totp:123456']);
    expect(onDone).toHaveBeenCalled();
  });

  it('shows the error and stays open on a wrong password', async () => {
    const onDone = jest.fn();
    await render(
      <StepUpForm usesPassword needsCode={false} onDone={onDone} onCancel={jest.fn()} />,
    );
    await fireEvent.changeText(screen.getByLabelText(en.stepUp.password), 'wrong');
    await fireEvent.press(screen.getByRole('button', { name: en.stepUp.confirm }));
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByText(en.authErrors.invalid_credentials)).toBeTruthy();
  });
});
