import { router, useLocalSearchParams } from 'expo-router';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import MapPin from 'lucide-react-native/icons/map-pin';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import Phone from 'lucide-react-native/icons/phone';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { CancellationTiers } from '@/components/domain/cancellation-tiers';
import { BottomBar } from '@/components/ui/bottom-bar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { OfflineBanner } from '@/components/ui/offline-banner';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TopBar } from '@/components/ui/top-bar';
import { Collapsible } from '@/features/halls/collapsible';
import { mapsLink, whatsappLink } from '@/features/halls/format';
import { Gallery } from '@/features/halls/gallery';
import { useHall } from '@/features/halls/hooks';
import { ReviewsSection } from '@/features/halls/reviews-section';
import {
  AvailabilityStrip,
  CapacitySection,
  FacilitiesGrid,
  FoodSection,
  fromPrice,
  PriceSummary,
  TimingsSection,
} from '@/features/halls/sections';
import type { CancellationTier, Food } from '@/features/halls/types';
import { errorMessage } from '@/lib/errors';
import { formatINR } from '@/lib/format';
import { useColors } from '@/theme/hooks';

function Action({
  icon,
  label,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="min-h-12 flex-1 flex-row items-center justify-center gap-2 rounded-input border border-line bg-surface px-2"
    >
      {icon}
      <Text variant="secondary" className="font-semibold">
        {label}
      </Text>
    </Pressable>
  );
}

export default function HallDetailScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, isPending, error, refetch } = useHall(id);

  if (isPending) {
    return (
      <Screen>
        <TopBar />
        <View className="gap-4">
          <Skeleton className="aspect-[3/2] w-full" />
          <Skeleton className="h-7 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-32 w-full" />
        </View>
      </Screen>
    );
  }
  if (!data) {
    return (
      <Screen>
        <TopBar />
        <EmptyState
          title={error ? t('hall.loadError') : t('hall.notFoundTitle')}
          body={error ? errorMessage(error) : t('hall.notFoundBody')}
          actionLabel={error ? t('common.retry') : t('hall.backToExplore')}
          onAction={() => (error ? void refetch() : router.replace('/explore'))}
        />
      </Screen>
    );
  }

  const { hall } = data;
  const from = fromPrice(data.slot_rules);
  const place = [hall.locality, hall.city].filter(Boolean).join(', ');
  const checkDates = () => router.push({ pathname: '/hall/[id]/book/slot', params: { id } });

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={{ paddingTop: insets.top }} className="bg-surface-2">
          <OfflineBanner />
          <Gallery hallId={id} photos={data.photos} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/explore'))}
            style={{ top: insets.top + 8 }}
            className="absolute left-3 h-11 w-11 items-center justify-center rounded-full bg-surface"
          >
            <ChevronLeft color={c.ink} size={24} />
          </Pressable>
        </View>
        <View className="gap-3 px-gutter pt-4">
          <View className="gap-1">
            <Text variant="title" accessibilityRole="header">
              {hall.name}
            </Text>
            {place ? <Text tone="muted">{place}</Text> : null}
          </View>
          <View className="flex-row gap-2">
            <Action
              icon={<MapPin color={c.accent} size={18} />}
              label={t('hall.openMaps')}
              onPress={() => void Linking.openURL(mapsLink(hall))}
            />
            {hall.contact_phone ? (
              <>
                <Action
                  icon={<Phone color={c.accent} size={18} />}
                  label={t('hall.call')}
                  onPress={() => void Linking.openURL(`tel:${hall.contact_phone}`)}
                />
                <Action
                  icon={<MessageCircle color={c.accent} size={18} />}
                  label={t('hall.whatsapp')}
                  onPress={() =>
                    void Linking.openURL(
                      whatsappLink(
                        hall.contact_phone!,
                        t('hall.whatsappText', { name: hall.name }),
                      ),
                    )
                  }
                />
              </>
            ) : null}
          </View>
          <PriceSummary detail={data} />
          <View>
            <Collapsible title={t('hall.section.availability')}>
              <AvailabilityStrip hallId={id} timezone={hall.timezone} />
            </Collapsible>
            <Collapsible title={t('hall.section.capacity')}>
              <CapacitySection detail={data} />
            </Collapsible>
            <Collapsible title={t('hall.section.facilities')}>
              <FacilitiesGrid facilities={hall.facilities} />
            </Collapsible>
            <Collapsible title={t('hall.section.food')}>
              <FoodSection food={(hall.food as Food | null) ?? {}} />
            </Collapsible>
            <Collapsible title={t('hall.section.timings')}>
              <TimingsSection detail={data} />
            </Collapsible>
            {hall.rules ? (
              <Collapsible title={t('hall.section.rules')}>
                <Text variant="secondary">{hall.rules}</Text>
              </Collapsible>
            ) : null}
            <Collapsible title={t('hall.section.cancellation')}>
              <CancellationTiers tiers={hall.cancellation_tiers as CancellationTier[]} />
            </Collapsible>
            <Collapsible title={t('hall.section.reviews')}>
              <ReviewsSection
                hallId={id}
                avg={hall.public_rating_avg}
                count={hall.public_rating_count}
              />
            </Collapsible>
            {hall.description ? (
              <Collapsible title={t('hall.section.about')}>
                <Text variant="secondary">{hall.description}</Text>
              </Collapsible>
            ) : null}
          </View>
        </View>
      </ScrollView>
      <BottomBar>
        <View className="flex-row items-center gap-4">
          <View className="flex-1">
            {from ? (
              <Text className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>
                {t('hall.fromShort', { price: formatINR(from.paise) })}
              </Text>
            ) : null}
            <Text variant="caption" tone="muted">
              {t(from?.unit === 'hour' ? 'hall.perHour' : 'hall.perSession')}
            </Text>
          </View>
          <Button label={t('hall.checkDates')} onPress={checkDates} className="flex-1" />
        </View>
      </BottomBar>
    </View>
  );
}
