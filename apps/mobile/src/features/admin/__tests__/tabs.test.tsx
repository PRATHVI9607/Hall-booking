import { screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';

import '@/i18n';
import { useAuthStore } from '@/stores/auth';

import ManagerTabs from '../../../../app/(manager)/(tabs)/_layout';

const stub = (name: string) =>
  function Stub() {
    return <Text>{name}</Text>;
  };

const routes = {
  '(manager)/(tabs)/_layout': ManagerTabs,
  '(manager)/(tabs)/today': stub('today'),
  '(manager)/(tabs)/calendar': stub('calendar'),
  '(manager)/(tabs)/requests': stub('requests'),
  '(manager)/(tabs)/halls/index': stub('halls'),
  '(manager)/(tabs)/feedback': stub('feedback'),
  '(manager)/(tabs)/admin': stub('admin'),
  explore: stub('explore'),
};

const signIn = (isAdmin: boolean) =>
  useAuthStore.setState({
    session: {} as never,
    profile: { is_manager: true, is_admin: isAdmin },
    aal: 'aal1',
  });

describe('Manager tabs', () => {
  it('has no Admin tab for a manager who is not an admin', async () => {
    signIn(false);
    await renderRouter(routes, { initialUrl: '/today' });
    expect(screen.getByText('today')).toBeTruthy();
    expect(screen.queryByLabelText(/Admin/)).toBeNull();
  });

  it('shows the Admin tab to admins', async () => {
    signIn(true);
    await renderRouter(routes, { initialUrl: '/today' });
    expect(screen.getAllByLabelText(/Admin/).length).toBeGreaterThan(0);
  });
});
