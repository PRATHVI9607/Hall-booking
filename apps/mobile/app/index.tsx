import { Redirect } from 'expo-router';

import { welcomeSeen } from '@/features/auth/welcome';
import { useAuthStore } from '@/stores/auth';
import { useModeStore } from '@/stores/mode';

/**
 * Entry: Welcome once on first launch for signed-out users, then the tabs for the persisted
 * mode. The manager layout guards non-managers.
 */
export default function Index() {
  const mode = useModeStore((s) => s.mode);
  const signedIn = useAuthStore((s) => !!s.session);
  if (!signedIn && !welcomeSeen()) return <Redirect href="/welcome" />;
  return <Redirect href={mode === 'manager' ? '/today' : '/explore'} />;
}
