import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import '@/i18n';
import en from '@/i18n/en.json';
import { useAuthStore } from '@/stores/auth';

import { AdminGate } from '../gate';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/components/ui/toast', () => ({
  toast: Object.assign(jest.fn(), { error: jest.fn() }),
}));
jest.mock('@/features/auth/api', () => ({
  authErrorMessage: () => 'error',
  verifyTotp: jest.fn(),
}));
jest.mock('@/features/profile/mfa', () => ({
  getTotpFactor: jest.fn(async () => ({ id: 'f1', factor_type: 'totp', status: 'verified' })),
}));

const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
afterEach(() => client.clear());

const setup = async (profile: { is_admin: boolean } | null, aal: string | null) => {
  useAuthStore.setState({
    profile: profile ? { is_manager: true, ...profile } : null,
    aal,
  });
  await render(
    <QueryClientProvider client={client}>
      <AdminGate>
        <Text>Admin tools</Text>
      </AdminGate>
    </QueryClientProvider>,
  );
};

describe('AdminGate', () => {
  it('shows nothing of the admin tools to non-admins', async () => {
    await setup({ is_admin: false }, 'aal2');
    expect(screen.queryByText('Admin tools')).toBeNull();
    expect(screen.getByText(en.admin.onlyTitle)).toBeTruthy();
  });

  it('asks an aal1 admin for the authenticator code and says why', async () => {
    await setup({ is_admin: true }, 'aal1');
    expect(screen.queryByText('Admin tools')).toBeNull();
    expect(screen.getByText(en.admin.stepUpTitle)).toBeTruthy();
    expect(screen.getByText(en.admin.stepUpWhy)).toBeTruthy();
    expect(await screen.findByLabelText(en.auth.mfaCode)).toBeTruthy();
  });

  it('opens for an admin with a verified (aal2) session', async () => {
    await setup({ is_admin: true }, 'aal2');
    expect(screen.getByText('Admin tools')).toBeTruthy();
  });
});
