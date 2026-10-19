import { Redirect, Tabs } from 'expo-router';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import ClipboardList from 'lucide-react-native/icons/clipboard-list';
import Building from 'lucide-react-native/icons/building';
import MessageSquare from 'lucide-react-native/icons/message-square';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import Sun from 'lucide-react-native/icons/sun';
import { useTranslation } from 'react-i18next';

import { tabIcon } from '@/components/tab-icon';
import { useTabScreenOptions } from '@/components/tab-options';
import { useAuthStore } from '@/stores/auth';

export default function ManagerTabs() {
  const { t } = useTranslation();
  const options = useTabScreenOptions();
  const signedIn = useAuthStore((s) => !!s.session);
  const profile = useAuthStore((s) => s.profile);

  // Manager tabs need a manager account. Wait for the profile before deciding.
  if (!signedIn || (profile && !profile.is_manager)) return <Redirect href="/explore" />;

  return (
    <Tabs screenOptions={options}>
      <Tabs.Screen name="today" options={{ title: t('tabs.today'), tabBarIcon: tabIcon(Sun) }} />
      <Tabs.Screen
        name="calendar"
        options={{ title: t('tabs.calendar'), tabBarIcon: tabIcon(CalendarDays) }}
      />
      <Tabs.Screen
        name="requests"
        options={{ title: t('tabs.requests'), tabBarIcon: tabIcon(ClipboardList) }}
      />
      <Tabs.Screen
        name="halls/index"
        options={{ title: t('tabs.halls'), tabBarIcon: tabIcon(Building) }}
      />
      <Tabs.Screen
        name="feedback"
        options={{ title: t('tabs.feedback'), tabBarIcon: tabIcon(MessageSquare) }}
      />
      <Tabs.Screen
        name="admin"
        options={{
          title: t('tabs.admin'),
          tabBarIcon: tabIcon(ShieldCheck),
          href: profile?.is_admin ? undefined : null,
        }}
      />
    </Tabs>
  );
}
