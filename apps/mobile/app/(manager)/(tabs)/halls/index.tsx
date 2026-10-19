import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import ImageOff from 'lucide-react-native/icons/image-off';
import Plus from 'lucide-react-native/icons/plus';
import { memo } from 'react';
import { RefreshControl, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useMyHalls, useRefetchOnFocus } from '@/features/manage/hooks';
import { NoHalls } from '@/features/manage/no-halls';
import type { MyHall } from '@/features/manage/types';
import { photoUrl } from '@/lib/photos';
import { useColors } from '@/theme/hooks';

const HallRow = memo(function HallRow({ h }: { h: MyHall }) {
  const { t } = useTranslation();
  const c = useColors();
  const cover = h.hall_photos[0];
  const where = [h.locality, h.city].filter(Boolean).join(', ');
  const next = t(`manage.next.${h.status}`);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={[h.name, where, t(`status.hall.${h.status}`), next]
        .filter(Boolean)
        .join(', ')}
      onPress={() => router.push({ pathname: '/manage/hall/[id]', params: { id: h.id } })}
      className="mb-3 flex-row gap-3 rounded-card border border-line bg-surface p-3"
    >
      <View className="h-20 w-24 items-center justify-center overflow-hidden rounded-input bg-surface-2">
        {cover ? (
          <Image
            source={{ uri: photoUrl(cover.thumb_path) }}
            placeholder={cover.blurhash ? { blurhash: cover.blurhash } : undefined}
            contentFit="cover"
            style={{ width: 96, height: 80 }}
          />
        ) : (
          <ImageOff color={c['ink-muted']} size={22} />
        )}
      </View>
      <View className="flex-1 gap-1">
        <Text className="font-semibold" numberOfLines={2}>
          {h.name}
        </Text>
        {where ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {where}
          </Text>
        ) : null}
        <Badge kind="hall" status={h.status} />
        <Text variant="caption" tone="muted">
          {next}
        </Text>
      </View>
    </PressableScale>
  );
});

/** The manager's halls with status and what to do next (PRD §4.3). */
export default function Halls() {
  const { t } = useTranslation();
  const c = useColors();
  const halls = useMyHalls();
  useRefetchOnFocus(halls.refetch);

  return (
    <Screen>
      <View className="flex-row items-center justify-between pb-3 pt-2">
        <Text variant="title" accessibilityRole="header">
          {t('tabs.halls')}
        </Text>
        {halls.data?.length ? (
          <Button
            variant="ghost"
            label={t('manage.listHall')}
            icon={<Plus color={c.accent} size={18} />}
            onPress={() => router.push('/manage/hall/new/basics')}
          />
        ) : null}
      </View>
      <View className="-mx-gutter flex-1">
        <FlashList
          data={halls.data ?? []}
          keyExtractor={(h) => h.id}
          renderItem={({ item }) => <HallRow h={item} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          refreshControl={
            <RefreshControl
              refreshing={halls.isRefetching}
              onRefresh={() => void halls.refetch()}
              colors={[c.accent]}
              progressBackgroundColor={c.surface}
            />
          }
          ListEmptyComponent={
            halls.isPending ? (
              <View className="gap-3">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
              </View>
            ) : (
              <NoHalls error={halls.error} onRetry={() => void halls.refetch()} />
            )
          }
        />
      </View>
    </Screen>
  );
}
