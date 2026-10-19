import { Tabs } from 'expo-router';
import Bell from 'lucide-react-native/icons/bell';
import CalendarCheck from 'lucide-react-native/icons/calendar-check';
import Compass from 'lucide-react-native/icons/compass';
import User from 'lucide-react-native/icons/user';
import { useTranslation } from 'react-i18next';

import { tabIcon } from '@/components/tab-icon';
import { useTabScreenOptions } from '@/components/tab-options';
import { useNotificationsSync, useUnreadCount } from '@/features/notifications/api';

export default function CustomerTabs() {
  const { t } = useTranslation();
  useNotificationsSync();
  const unread = useUnreadCount();
  return (
    <Tabs screenOptions={useTabScreenOptions()}>
      <Tabs.Screen
        name="explore/index"
        options={{ title: t('tabs.explore'), tabBarIcon: tabIcon(Compass) }}
      />
      <Tabs.Screen
        name="bookings/index"
        options={{ title: t('tabs.bookings'), tabBarIcon: tabIcon(CalendarCheck) }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: t('tabs.inbox'),
          tabBarIcon: tabIcon(Bell),
          tabBarBadge: unread > 0 ? (unread > 9 ? '9+' : unread) : undefined,
          tabBarAccessibilityLabel:
            unread > 0 ? t('inbox.tabUnread', { count: unread }) : t('tabs.inbox'),
        }}
      />
      <Tabs.Screen
        name="profile/index"
        options={{ title: t('tabs.profile'), tabBarIcon: tabIcon(User) }}
      />
    </Tabs>
  );
}
