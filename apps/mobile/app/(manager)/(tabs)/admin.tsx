import { router } from 'expo-router';
import ClipboardCheck from 'lucide-react-native/icons/clipboard-check';
import Flag from 'lucide-react-native/icons/flag';
import FileClock from 'lucide-react-native/icons/file-clock';
import Settings from 'lucide-react-native/icons/settings';
import Banknote from 'lucide-react-native/icons/banknote';
import Users from 'lucide-react-native/icons/users';
import { useTranslation } from 'react-i18next';

import { ListRow } from '@/components/ui/list-row';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { AdminGate } from '@/features/admin/gate';

/** Admin hub (PRD §4.4). Hidden for non-admins; needs a TOTP-verified session. */
export default function Admin() {
  const { t } = useTranslation();
  return (
    <Screen scroll className="pb-section">
      <Text variant="title" accessibilityRole="header" className="pb-3 pt-2">
        {t('tabs.admin')}
      </Text>
      <AdminGate>
        <ListRow
          icon={ClipboardCheck}
          label={t('admin.verify.title')}
          hint={t('admin.verify.hint')}
          onPress={() => router.push('/verify')}
        />
        <ListRow
          icon={Flag}
          label={t('admin.reports.title')}
          hint={t('admin.reports.hint')}
          onPress={() => router.push('/reports')}
        />
        <ListRow
          icon={Banknote}
          label={t('admin.payments.title')}
          hint={t('admin.payments.hint')}
          onPress={() => router.push('/payments')}
        />
        <ListRow
          icon={Users}
          label={t('admin.users.title')}
          hint={t('admin.users.hint')}
          onPress={() => router.push('/users')}
        />
        <ListRow
          icon={FileClock}
          label={t('admin.audit.title')}
          hint={t('admin.audit.hint')}
          onPress={() => router.push('/audit')}
        />
        <ListRow
          icon={Settings}
          label={t('admin.config.title')}
          hint={t('admin.config.hint')}
          onPress={() => router.push('/config')}
        />
      </AdminGate>
    </Screen>
  );
}
