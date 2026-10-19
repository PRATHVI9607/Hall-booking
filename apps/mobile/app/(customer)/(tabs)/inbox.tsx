import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import Bell from 'lucide-react-native/icons/bell';
import { memo, useCallback } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import {
  type InboxItem,
  openNotificationTarget,
  useInbox,
  useMarkRead,
} from '@/features/notifications/api';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatTime } from '@/lib/format';
import { useAuthStore } from '@/stores/auth';
import { useColors } from '@/theme/hooks';

const Row = memo(function Row({ n, onPress }: { n: InboxItem; onPress: (n: InboxItem) => void }) {
  const { t } = useTranslation();
  const unread = !n.read_at;
  const when = `${formatDate(n.created_at)}, ${formatTime(n.created_at)}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${unread ? `${t('inbox.unread')}, ` : ''}${n.title}. ${n.body}. ${when}`}
      onPress={() => onPress(n)}
      className={`flex-row gap-3 border-b border-line px-gutter py-3 ${unread ? 'bg-surface' : ''}`}
    >
      <View className={`mt-2 h-2 w-2 rounded-full ${unread ? 'bg-accent' : 'bg-transparent'}`} />
      <View className="flex-1 gap-0.5">
        <Text className={unread ? 'font-semibold' : ''}>{n.title}</Text>
        <Text variant="secondary" tone="muted">
          {n.body}
        </Text>
        <Text variant="caption" tone="muted">
          {when}
        </Text>
      </View>
    </Pressable>
  );
});

export default function Inbox() {
  const { t } = useTranslation();
  const c = useColors();
  const signedIn = useAuthStore((s) => !!s.session);
  const inbox = useInbox();
  const markRead = useMarkRead();
  const unread = inbox.data?.some((n) => !n.read_at) ?? false;

  const onPress = useCallback(
    (n: InboxItem) => {
      if (!n.read_at) markRead.mutate([n.id]);
      openNotificationTarget(n.data);
    },
    [markRead],
  );

  if (!signedIn) {
    return (
      <Screen>
        <EmptyState
          icon={<Bell color={c.accent} size={40} />}
          title={t('inbox.signedOutTitle')}
          body={t('inbox.signedOutBody')}
          actionLabel={t('auth.signIn')}
          onAction={() => router.push({ pathname: '/sign-in', params: { next: '/inbox' } })}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <View className="flex-row items-center justify-between pb-2 pt-2">
        <Text variant="title" accessibilityRole="header">
          {t('tabs.inbox')}
        </Text>
        {unread ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('inbox.markAll')}
            onPress={() => markRead.mutate(undefined)}
            className="min-h-12 justify-center"
          >
            <Text tone="accent" className="font-semibold">
              {t('inbox.markAll')}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View className="-mx-gutter flex-1">
        <FlashList
          data={inbox.data ?? []}
          keyExtractor={(n) => n.id}
          renderItem={({ item }) => <Row n={item} onPress={onPress} />}
          refreshControl={
            <RefreshControl
              refreshing={inbox.isRefetching}
              onRefresh={() => void inbox.refetch()}
              colors={[c.accent]}
              progressBackgroundColor={c.surface}
            />
          }
          ListEmptyComponent={
            inbox.isPending ? (
              <View className="gap-3 px-gutter">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </View>
            ) : inbox.isError && !inbox.data ? (
              <EmptyState
                title={t('inbox.errorTitle')}
                body={errorMessage(inbox.error)}
                actionLabel={t('common.retry')}
                onAction={() => void inbox.refetch()}
              />
            ) : (
              <EmptyState
                icon={<Bell color={c['ink-muted']} size={36} />}
                title={t('inbox.emptyTitle')}
                body={t('inbox.emptyBody')}
                actionLabel={t('bookings.findHall')}
                onAction={() => router.navigate('/explore')}
              />
            )
          }
        />
      </View>
    </Screen>
  );
}
