import { addLocalDays, formatDay, todayIn } from '@mantapa/shared';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { errorMessage } from '@/lib/errors';
import { useIsOnline } from '@/lib/network';

import { useCreateBlock } from './hooks';
import { blockRange } from './ranges';
import { normalizeClock } from './schemas';
import type { MyHall } from './types';

/** Block a date or part of it with a reason (PRD §4.3, create_block). */
export function BlockSheetContent({
  halls,
  hallId: initialHall,
  date: initialDate,
  onDone,
}: {
  halls: MyHall[];
  hallId: string | null;
  date: string | null;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const online = useIsOnline();
  const create = useCreateBlock();
  const [hallId, setHallId] = useState(initialHall ?? halls[0]?.id ?? null);
  const hall = halls.find((h) => h.id === hallId) ?? null;
  const tz = hall?.timezone ?? 'Asia/Kolkata';
  const today = useMemo(() => todayIn(tz), [tz]);
  const dates = useMemo(
    () => Array.from({ length: 90 }, (_, i) => addLocalDays(today, i)),
    [today],
  );
  const [date, setDate] = useState(initialDate ?? today);
  const [wholeDay, setWholeDay] = useState(true);
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('18:00');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const suggestions = [t('block.maintenance'), t('block.holiday'), t('block.private')];

  const submit = () => {
    if (!hallId) return;
    if (!online) return setError(errorMessage('NETWORK_OFFLINE'));
    if (!reason.trim()) return setError(t('validation.blockReasonRequired'));
    const range = blockRange(date, wholeDay, normalizeClock(start), normalizeClock(end), tz);
    if ('error' in range) return setError(t(range.error));
    setError(null);
    create.mutate(
      { hallId, ...range, reason },
      {
        onSuccess: () => {
          toast(t('block.done', { date: formatDay(date) }));
          onDone();
        },
        onError: (err) => setError(errorMessage(err)),
      },
    );
  };

  return (
    <View className="gap-4 pt-2">
      <Text variant="heading" accessibilityRole="header">
        {t('block.title')}
      </Text>
      {halls.length > 1 ? (
        <View className="flex-row flex-wrap gap-2">
          {halls.map((h) => (
            <Chip
              key={h.id}
              label={h.name}
              selected={h.id === hallId}
              onPress={() => setHallId(h.id)}
            />
          ))}
        </View>
      ) : null}
      {initialDate ? (
        <Text className="font-semibold">{formatDay(date, true)}</Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2"
        >
          {dates.map((d) => (
            <Chip key={d} label={formatDay(d)} selected={d === date} onPress={() => setDate(d)} />
          ))}
        </ScrollView>
      )}
      <Checkbox checked={wholeDay} onChange={setWholeDay} label={t('block.wholeDay')} />
      {wholeDay ? null : (
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Input
              label={t('block.from')}
              value={start}
              onChangeText={setStart}
              onBlur={() => setStart(normalizeClock(start))}
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
          </View>
          <View className="flex-1">
            <Input
              label={t('block.to')}
              value={end}
              onChangeText={setEnd}
              onBlur={() => setEnd(normalizeClock(end))}
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
          </View>
        </View>
      )}
      <View className="flex-row flex-wrap gap-2">
        {suggestions.map((s) => (
          <Chip key={s} label={s} selected={reason === s} onPress={() => setReason(s)} />
        ))}
      </View>
      <Input
        label={t('block.reason')}
        value={reason}
        onChangeText={setReason}
        placeholder={t('block.reasonPlaceholder')}
        maxLength={300}
      />
      <Text variant="caption" tone="muted">
        {t('block.privateNote')}
      </Text>
      {error ? (
        <Text variant="secondary" tone="danger" accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      <View className="gap-2">
        <Button label={t('block.confirm')} loading={create.isPending} onPress={submit} />
        <Button
          variant="secondary"
          label={t('common.notNow')}
          onPress={onDone}
          disabled={create.isPending}
        />
      </View>
    </View>
  );
}
