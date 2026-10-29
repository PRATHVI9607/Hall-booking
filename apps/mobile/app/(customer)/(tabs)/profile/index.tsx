import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import Bell from 'lucide-react-native/icons/bell';
import Building from 'lucide-react-native/icons/building';
import FileText from 'lucide-react-native/icons/file-text';
import LifeBuoy from 'lucide-react-native/icons/life-buoy';
import LogOut from 'lucide-react-native/icons/log-out';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import Trash from 'lucide-react-native/icons/trash';
import UserPen from 'lucide-react-native/icons/user-pen';
import { useRef } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { LanguageSwitch } from '@/components/domain/language-switch';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { ListRow } from '@/components/ui/list-row';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { signOut } from '@/features/auth/api';
import { useBecomeManager, useProfile } from '@/features/profile/api';
import { errorMessage } from '@/lib/errors';
import { useAuthStore } from '@/stores/auth';
import { useModeStore } from '@/stores/mode';
import { type ThemePreference, useThemeStore } from '@/stores/theme';

const themes: ThemePreference[] = ['system', 'light', 'dark'];

export default function Profile() {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const isManager = useAuthStore((s) => !!s.profile?.is_manager);
  const profile = useProfile().data;
  const setMode = useModeStore((s) => s.setMode);
  const { preference, setPreference } = useThemeStore();
  const becomeManager = useBecomeManager();
  const listSheet = useRef<BottomSheetModal>(null);

  const toManager = () => {
    setMode('manager');
    router.replace('/today');
  };

  return (
    <Screen scroll className="pb-section">
      <Text variant="title" accessibilityRole="header" className="pb-3 pt-2">
        {t('tabs.profile')}
      </Text>
      {user ? (
        <Card className="gap-0.5">
          <Text variant="heading">{profile?.full_name || t('profile.noName')}</Text>
          <Text variant="secondary" tone="muted">
            {user.email}
          </Text>
        </Card>
      ) : (
        <Card className="gap-3">
          <Text variant="heading">{t('profile.signedOutTitle')}</Text>
          <Text variant="secondary" tone="muted">
            {t('profile.signedOutBody')}
          </Text>
          <Button
            label={t('auth.signIn')}
            onPress={() => router.push({ pathname: '/sign-in', params: { next: '/profile' } })}
          />
          <Button
            variant="secondary"
            label={t('auth.signUp')}
            onPress={() => router.push('/sign-up')}
          />
        </Card>
      )}

      {user ? (
        <>
          <SectionHeader title={t('profile.account')} />
          <ListRow
            icon={UserPen}
            label={t('profile.edit')}
            onPress={() => router.push('/account/edit')}
          />
          <ListRow
            icon={ShieldCheck}
            label={t('profile.security')}
            onPress={() => router.push('/account/security')}
          />
          <ListRow
            icon={Bell}
            label={t('profile.notifications')}
            onPress={() => router.push('/account/notifications')}
          />
        </>
      ) : null}

      <SectionHeader title={t('appearance.title')} />
      <View className="flex-row gap-2 pt-2">
        {themes.map((theme) => (
          <Chip
            key={theme}
            label={t(`appearance.${theme}`)}
            selected={preference === theme}
            onPress={() => setPreference(theme)}
          />
        ))}
      </View>

      <SectionHeader title={t('language.title')} />
      <View className="pt-2">
        <LanguageSwitch />
      </View>

      {user ? (
        <>
          <SectionHeader title={t('profile.hallOwners')} />
          {isManager ? (
            <ListRow
              icon={Building}
              label={t('mode.toManager')}
              hint={t('profile.managerHint')}
              onPress={toManager}
            />
          ) : (
            <ListRow
              icon={Building}
              label={t('profile.listHall')}
              hint={t('profile.listHallHint')}
              onPress={() => listSheet.current?.present()}
            />
          )}
        </>
      ) : null}

      <SectionHeader title={t('profile.support')} />
      <ListRow
        icon={LifeBuoy}
        label={t('profile.help')}
        onPress={() => router.push('/account/help')}
      />
      <ListRow
        icon={FileText}
        label={t('legal.terms')}
        onPress={() => router.push('/legal/terms')}
      />
      <ListRow
        icon={FileText}
        label={t('legal.privacy')}
        onPress={() => router.push('/legal/privacy')}
      />

      {user ? (
        <View className="pt-section">
          <ListRow
            icon={LogOut}
            label={t('profile.signOut')}
            onPress={async () => {
              await signOut();
              toast(t('profile.signedOut'));
            }}
          />
          <ListRow
            icon={Trash}
            label={t('profile.delete')}
            danger
            onPress={() => router.push('/account/delete')}
          />
        </View>
      ) : null}

      <Text variant="caption" tone="muted" className="pt-section text-center">
        {t('profile.version', { version: Constants.expoConfig?.version ?? '' })}
      </Text>

      <Sheet ref={listSheet}>
        <View className="gap-4 pt-2">
          <Text variant="heading" accessibilityRole="header">
            {t('profile.listHall')}
          </Text>
          <Text tone="muted">{t('profile.listHallBody')}</Text>
          <Button
            label={t('profile.listHallConfirm')}
            loading={becomeManager.isPending}
            onPress={() =>
              becomeManager.mutate(undefined, {
                onSuccess: () => {
                  listSheet.current?.dismiss();
                  toManager();
                },
                onError: (err) => toast.error(errorMessage(err)),
              })
            }
          />
          <Button
            variant="secondary"
            label={t('common.notNow')}
            onPress={() => listSheet.current?.dismiss()}
          />
        </View>
      </Sheet>
    </Screen>
  );
}
