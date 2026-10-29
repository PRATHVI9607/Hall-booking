import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { formatDay } from '@mantapa/shared';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import Search from 'lucide-react-native/icons/search';
import SearchX from 'lucide-react-native/icons/search-x';
import X from 'lucide-react-native/icons/x';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Logo } from '@/components/brand/logo';
import { HallCard } from '@/components/domain/hall-card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { type FilterSection, FilterSheetContent } from '@/features/explore/filter-sheet';
import { facilityLabel } from '@/features/halls/facilities';
import { useHallSearch } from '@/features/halls/hooks';
import { EMPTY_FILTERS, type HallFilters, type HallSummary } from '@/features/halls/types';
import { errorMessage } from '@/lib/errors';
import { formatINR } from '@/lib/format';
import { useColors } from '@/theme/hooks';

function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      hitSlop={4}
      onPress={onPress}
      className={`h-10 flex-row items-center gap-1 rounded-input border px-3 ${active ? 'border-accent bg-accent' : 'border-line bg-surface'}`}
    >
      <Text
        variant="secondary"
        tone={active ? 'accent-ink' : 'ink'}
        className={active ? 'font-semibold' : ''}
      >
        {label}
      </Text>
      <ChevronDown color={active ? c['accent-ink'] : c['ink-muted']} size={16} />
    </PressableScale>
  );
}

function CardSkeleton() {
  return (
    <View className="mb-4 overflow-hidden rounded-card border border-line bg-surface">
      <Skeleton className="aspect-[3/2] w-full rounded-none" />
      <View className="gap-2 p-4">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-2/5" />
      </View>
    </View>
  );
}

export default function Explore() {
  const { t } = useTranslation();
  const c = useColors();
  const [filters, setFilters] = useState<HallFilters>(EMPTY_FILTERS);
  const [query, setQuery] = useState('');
  const [section, setSection] = useState<FilterSection>('date');
  const sheet = useRef<BottomSheetModal>(null);
  const search = useHallSearch(filters);

  // Debounce typing so each keystroke doesn't hit the network.
  useEffect(() => {
    const id = setTimeout(() => setFilters((f) => (f.q === query ? f : { ...f, q: query })), 300);
    return () => clearTimeout(id);
  }, [query]);

  const patch = useCallback((p: Partial<HallFilters>) => setFilters((f) => ({ ...f, ...p })), []);
  const open = (s: FilterSection) => {
    setSection(s);
    sheet.current?.present();
  };
  const onPressHall = useCallback((id: string) => router.push(`/hall/${id}`), []);
  const items = useMemo(() => search.data?.pages.flatMap((p) => p.items) ?? [], [search.data]);
  const anyFilter =
    !!filters.date ||
    !!filters.guests ||
    !!filters.budgetMax ||
    !!filters.food ||
    filters.facilities.length > 0 ||
    !!filters.eventType;

  const chips: { key: FilterSection; label: string; active: boolean }[] = [
    {
      key: 'date',
      label: filters.date ? formatDay(filters.date) : t('explore.filter.date'),
      active: !!filters.date,
    },
    {
      key: 'guests',
      label: filters.guests
        ? t('explore.guestsAtLeast', { count: filters.guests })
        : t('explore.filter.guests'),
      active: !!filters.guests,
    },
    {
      key: 'budget',
      label: filters.budgetMax
        ? t('explore.upTo', { price: formatINR(filters.budgetMax) })
        : t('explore.filter.budget'),
      active: !!filters.budgetMax,
    },
    {
      key: 'food',
      label: filters.food ? t(`food.${filters.food}`) : t('explore.filter.food'),
      active: !!filters.food,
    },
    {
      key: 'facilities',
      label:
        filters.facilities.length === 1
          ? facilityLabel(filters.facilities[0]!)
          : filters.facilities.length > 1
            ? t('explore.facilitiesCount', { count: filters.facilities.length })
            : t('explore.filter.facilities'),
      active: filters.facilities.length > 0,
    },
    {
      key: 'eventType',
      label: filters.eventType ?? t('explore.filter.eventType'),
      active: !!filters.eventType,
    },
    { key: 'sort', label: t(`explore.sort.${filters.sort}`), active: false },
  ];

  const empty = () => {
    if (search.isPending) {
      return (
        <View accessibilityLabel={t('common.loading')} accessible>
          <CardSkeleton />
          <CardSkeleton />
        </View>
      );
    }
    if (search.isError && items.length === 0) {
      return (
        <EmptyState
          title={t('explore.errorTitle')}
          body={errorMessage(search.error)}
          actionLabel={t('common.retry')}
          onAction={() => void search.refetch()}
        />
      );
    }
    return (
      <View className="items-center gap-3 px-gutter py-section">
        <SearchX color={c['ink-muted']} size={36} />
        <Text variant="heading" className="text-center" accessibilityRole="header">
          {t('explore.emptyTitle')}
        </Text>
        <View className="w-full gap-2">
          {filters.date ? (
            <Button
              variant="secondary"
              label={t('explore.clearDate')}
              onPress={() => patch({ date: null })}
            />
          ) : null}
          {filters.budgetMax ? (
            <Button
              variant="secondary"
              label={t('explore.widenBudget')}
              onPress={() => patch({ budgetMax: null })}
            />
          ) : null}
          {anyFilter || filters.q ? (
            <Button
              variant="ghost"
              label={t('explore.clearAll')}
              onPress={() => {
                setQuery('');
                setFilters(EMPTY_FILTERS);
              }}
            />
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <Screen offlineLabel={t('explore.offline')}>
      <View className="-mx-gutter flex-1">
        <View className="gap-3 px-gutter pb-3 pt-2">
          <View className="flex-row items-center gap-2">
            <Logo variant="mark" size={28} />
            <Text variant="title" accessibilityRole="header">
              {t('explore.title')}
            </Text>
          </View>
          <View className="min-h-12 flex-row items-center rounded-input border border-line bg-surface-2 pl-3">
            <Search color={c['ink-muted']} size={18} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('explore.searchPlaceholder')}
              placeholderTextColor={c['ink-muted']}
              accessibilityLabel={t('explore.searchLabel')}
              returnKeyType="search"
              maxFontSizeMultiplier={1.3}
              className="min-h-12 flex-1 px-2 font-sans text-body text-ink"
            />
            {query ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('explore.clearSearch')}
                onPress={() => setQuery('')}
                className="h-12 w-12 items-center justify-center"
              >
                <X color={c['ink-muted']} size={18} />
              </Pressable>
            ) : null}
          </View>
        </View>
        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2 px-gutter pb-3"
          >
            {chips.map((chip) => (
              <FilterChip
                key={chip.key}
                label={chip.label}
                active={chip.active}
                onPress={() => open(chip.key)}
              />
            ))}
          </ScrollView>
        </View>
        <FlashList
          data={items}
          keyExtractor={(h: HallSummary) => h.id}
          renderItem={({ item }) => (
            <View className="mb-4">
              <HallCard hall={item} onPress={onPressHall} />
            </View>
          )}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          onEndReachedThreshold={0.6}
          onEndReached={() => {
            if (search.hasNextPage && !search.isFetchingNextPage) void search.fetchNextPage();
          }}
          ListEmptyComponent={empty}
          ListFooterComponent={search.isFetchingNextPage ? <CardSkeleton /> : null}
          refreshControl={
            <RefreshControl
              refreshing={search.isRefetching && !search.isFetchingNextPage}
              onRefresh={() => void search.refetch()}
              colors={[c.accent]}
              progressBackgroundColor={c.surface}
            />
          }
          keyboardDismissMode="on-drag"
        />
        <Sheet ref={sheet}>
          <FilterSheetContent
            section={section}
            filters={filters}
            onChange={patch}
            onDone={() => sheet.current?.dismiss()}
          />
        </Sheet>
      </View>
    </Screen>
  );
}
