import { FlashList } from '@shopify/flash-list';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Search from 'lucide-react-native/icons/search';
import UserX from 'lucide-react-native/icons/user-x';
import { memo, useEffect, useState } from 'react';
import { Alert, RefreshControl, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { type AdminUser, adminKeys, searchUsers, setUserDisabled } from '@/features/admin/api';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { useAuthStore } from '@/stores/auth';
import { useColors } from '@/theme/hooks';

const UserRow = memo(function UserRow({
  u,
  self,
  busy,
  onToggle,
}: {
  u: AdminUser;
  self: boolean;
  busy: boolean;
  onToggle: (u: AdminUser) => void;
}) {
  const { t } = useTranslation();
  const roles = [
    u.is_admin ? t('admin.users.admin') : null,
    u.is_manager ? t('admin.users.manager') : null,
    u.deleted_at ? t('admin.users.deleted') : null,
    u.disabled_at ? t('admin.users.disabled') : null,
  ].filter(Boolean);
  return (
    <View className="mb-3 flex-row items-center gap-3 rounded-card border border-line bg-surface p-4">
      <View className="flex-1 gap-0.5" accessible>
        <Text className="font-semibold">{u.full_name || t('admin.users.noName')}</Text>
        <Text variant="caption" tone="muted">
          {[u.phone, t('admin.users.joined', { date: formatDate(u.created_at) })]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {roles.length ? (
          <Text
            variant="caption"
            tone={u.disabled_at ? 'danger' : 'muted'}
            className="font-semibold"
          >
            {roles.join(' · ')}
          </Text>
        ) : null}
      </View>
      {self || u.deleted_at ? null : (
        <Button
          variant={u.disabled_at ? 'secondary' : 'ghost'}
          label={t(u.disabled_at ? 'admin.users.enable' : 'admin.users.disable')}
          accessibilityLabel={t(
            u.disabled_at ? 'admin.users.enableName' : 'admin.users.disableName',
            {
              name: u.full_name || u.phone || '',
            },
          )}
          loading={busy}
          onPress={() => onToggle(u)}
        />
      )}
    </View>
  );
});

/** Find users by name or phone; disable or re-enable sign-in (PRD §4.4). */
export default function UsersScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const qc = useQueryClient();
  const me = useAuthStore((s) => s.user?.id);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(id);
  }, [text]);
  const users = useQuery({ queryKey: adminKeys.users(q), queryFn: () => searchUsers(q) });
  const toggle = useMutation({
    mutationFn: (u: AdminUser) => setUserDisabled(u.id, !u.disabled_at),
    onSuccess: (_, u) =>
      toast(t(u.disabled_at ? 'admin.users.enabled' : 'admin.users.disabledToast')),
    onError: (err) => toast.error(errorMessage(err)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });

  const onToggle = (u: AdminUser) => {
    if (u.disabled_at) return toggle.mutate(u);
    Alert.alert(
      t('admin.users.disableTitle', { name: u.full_name || u.phone || '' }),
      t('admin.users.disableBody'),
      [
        { text: t('common.notNow'), style: 'cancel' },
        { text: t('admin.users.disable'), style: 'destructive', onPress: () => toggle.mutate(u) },
      ],
    );
  };

  return (
    <Screen>
      <TopBar title={t('admin.users.title')} />
      <View className="mb-3 min-h-12 flex-row items-center rounded-input border border-line bg-surface-2 pl-3">
        <Search color={c['ink-muted']} size={18} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={t('admin.users.search')}
          placeholderTextColor={c['ink-muted']}
          accessibilityLabel={t('admin.users.search')}
          autoCorrect={false}
          returnKeyType="search"
          maxFontSizeMultiplier={1.3}
          className="min-h-12 flex-1 px-2 font-sans text-body text-ink"
        />
      </View>
      <View className="-mx-gutter flex-1">
        <FlashList
          data={users.data ?? []}
          keyExtractor={(u) => u.id}
          extraData={toggle.variables?.id}
          renderItem={({ item }) => (
            <UserRow
              u={item}
              self={item.id === me}
              busy={toggle.isPending && toggle.variables?.id === item.id}
              onToggle={onToggle}
            />
          )}
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          refreshControl={
            <RefreshControl
              refreshing={users.isRefetching}
              onRefresh={() => void users.refetch()}
              colors={[c.accent]}
              progressBackgroundColor={c.surface}
            />
          }
          ListEmptyComponent={
            users.isPending ? (
              <View className="gap-3">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </View>
            ) : users.isError ? (
              <EmptyState
                title={t('manage.loadFailed')}
                body={errorMessage(users.error)}
                actionLabel={t('common.retry')}
                onAction={() => void users.refetch()}
              />
            ) : (
              <EmptyState
                icon={<UserX color={c['ink-muted']} size={36} />}
                title={t('admin.users.empty')}
              />
            )
          }
        />
      </View>
    </Screen>
  );
}
