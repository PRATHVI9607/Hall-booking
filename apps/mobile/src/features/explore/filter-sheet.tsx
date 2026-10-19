import { addLocalDays, formatDay, todayIn } from '@mantapa/shared';
import * as Location from 'expo-location';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { EVENT_TYPES, FACILITIES, facilityLabel } from '@/features/halls/facilities';
import type { FoodMode, HallFilters, SortKey } from '@/features/halls/types';
import { formatINR } from '@/lib/format';

export type FilterSection =
  'date' | 'guests' | 'budget' | 'food' | 'facilities' | 'eventType' | 'sort';

export const GUEST_STEPS = [50, 100, 200, 300, 500, 1000];
export const BUDGET_STEPS = [1_000_000, 2_500_000, 5_000_000, 10_000_000];
const FOOD: FoodMode[] = ['in_house', 'outside_allowed', 'none'];
const SORTS: SortKey[] = ['relevance', 'price_asc', 'capacity'];

/**
 * "Nearest" (PRD §4.2): offered once location permission is granted. Permission is asked only
 * when the user taps "Use my location"; the position stays in memory for this search only.
 */
function NearestSort({
  filters,
  onChange,
}: {
  filters: HallFilters;
  onChange: (patch: Partial<HallFilters>) => void;
}) {
  const { t } = useTranslation();
  const [granted, setGranted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void Location.getForegroundPermissionsAsync()
      .then((p) => setGranted(p.granted))
      .catch(() => setGranted(false));
  }, []);

  const pickNearest = async () => {
    setBusy(true);
    try {
      const perm = granted ? { granted: true } : await Location.requestForegroundPermissionsAsync();
      setGranted(perm.granted);
      if (!perm.granted) return void toast.error(t('explore.locationDenied'));
      const pos =
        (await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 })) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      onChange({ sort: 'nearest', near: { lat: pos.coords.latitude, lng: pos.coords.longitude } });
    } catch {
      toast.error(t('explore.locationFailed'));
    } finally {
      setBusy(false);
    }
  };

  if (granted === null) return null;
  if (!granted) {
    return (
      <View className="w-full gap-1">
        <Button
          variant="secondary"
          label={t('explore.useLocation')}
          loading={busy}
          onPress={() => void pickNearest()}
        />
        <Text variant="caption" tone="muted">
          {t('explore.locationNote')}
        </Text>
      </View>
    );
  }
  return (
    <Chip
      label={t('explore.sort.nearest')}
      selected={filters.sort === 'nearest'}
      onPress={() => void pickNearest()}
    />
  );
}

type Props = {
  section: FilterSection;
  filters: HallFilters;
  onChange: (patch: Partial<HallFilters>) => void;
  onDone: () => void;
};

/** One filter section at a time; every tap applies immediately. */
export function FilterSheetContent({ section, filters, onChange, onDone }: Props) {
  const { t } = useTranslation();
  const dates = useMemo(() => {
    const today = todayIn();
    return Array.from({ length: 60 }, (_, i) => addLocalDays(today, i));
  }, []);

  const row = (children: React.ReactNode) => (
    <View className="flex-row flex-wrap gap-2">{children}</View>
  );

  const body = (() => {
    switch (section) {
      case 'date':
        return (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2"
          >
            <Chip
              label={t('explore.anyDate')}
              selected={!filters.date}
              onPress={() => onChange({ date: null })}
            />
            {dates.map((d) => (
              <Chip
                key={d}
                label={formatDay(d)}
                selected={filters.date === d}
                onPress={() => onChange({ date: d })}
              />
            ))}
          </ScrollView>
        );
      case 'guests':
        return row(
          <>
            <Chip
              label={t('explore.any')}
              selected={!filters.guests}
              onPress={() => onChange({ guests: null })}
            />
            {GUEST_STEPS.map((g) => (
              <Chip
                key={g}
                label={t('explore.guestsAtLeast', { count: g })}
                selected={filters.guests === g}
                onPress={() => onChange({ guests: g })}
              />
            ))}
          </>,
        );
      case 'budget':
        return row(
          <>
            <Chip
              label={t('explore.any')}
              selected={!filters.budgetMax}
              onPress={() => onChange({ budgetMax: null })}
            />
            {BUDGET_STEPS.map((b) => (
              <Chip
                key={b}
                label={t('explore.upTo', { price: formatINR(b) })}
                selected={filters.budgetMax === b}
                onPress={() => onChange({ budgetMax: b })}
              />
            ))}
          </>,
        );
      case 'food':
        return row(
          <>
            <Chip
              label={t('explore.any')}
              selected={!filters.food}
              onPress={() => onChange({ food: null })}
            />
            {FOOD.map((f) => (
              <Chip
                key={f}
                label={t(`food.${f}`)}
                selected={filters.food === f}
                onPress={() => onChange({ food: f })}
              />
            ))}
          </>,
        );
      case 'facilities':
        return row(
          Object.keys(FACILITIES).map((f) => {
            const on = filters.facilities.includes(f);
            return (
              <Chip
                key={f}
                label={facilityLabel(f)}
                selected={on}
                onPress={() =>
                  onChange({
                    facilities: on
                      ? filters.facilities.filter((x) => x !== f)
                      : [...filters.facilities, f],
                  })
                }
              />
            );
          }),
        );
      case 'eventType':
        return row(
          <>
            <Chip
              label={t('explore.any')}
              selected={!filters.eventType}
              onPress={() => onChange({ eventType: null })}
            />
            {EVENT_TYPES.map((e) => (
              <Chip
                key={e}
                label={e}
                selected={filters.eventType === e}
                onPress={() => onChange({ eventType: e })}
              />
            ))}
          </>,
        );
      case 'sort':
        return row(
          <>
            {SORTS.map((s) => (
              <Chip
                key={s}
                label={t(`explore.sort.${s}`)}
                selected={filters.sort === s}
                onPress={() => onChange({ sort: s, near: null })}
              />
            ))}
            <NearestSort filters={filters} onChange={onChange} />
          </>,
        );
    }
  })();

  return (
    <View className="gap-4 pt-2">
      <Text variant="heading" accessibilityRole="header">
        {t(`explore.filter.${section}`)}
      </Text>
      {body}
      <Button label={t('explore.showHalls')} onPress={onDone} />
    </View>
  );
}
