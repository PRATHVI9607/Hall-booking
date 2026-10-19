import { Redirect, Stack } from 'expo-router';

import { useAdminAccess } from '@/features/admin/gate';

/** Admin screens: deep links land on the admin hub (step-up) unless aal2 admin. */
export default function AdminLayout() {
  if (useAdminAccess() !== 'ok') return <Redirect href="/admin" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
