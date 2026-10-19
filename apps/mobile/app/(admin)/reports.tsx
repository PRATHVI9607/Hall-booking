import { FlashList } from '@shopify/flash-list';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import { memo, useMemo, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { RatingStars } from '@/components/domain/rating-stars';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import {
  adminKeys,
  moderateReview,
  type ReportedReview,
  reportedReviews,
} from '@/features/admin/api';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { useColors } from '@/theme/hooks';

const ReportCard = memo(function ReportCard({
  r,
  busy,
  onModerate,
}: {
  r: ReportedReview;
  busy: boolean;
  onModerate: (id: string, status: 'approved' | 'hidden') => void;
}) {
  const { t } = useTranslation();
  const hidden = r.moderation_status === 'hidden';
  return (
    <View className="mb-3 gap-2 rounded-card border border-line bg-surface p-4">
      <View className="flex-row items-center gap-2">
        <RatingStars value={r.rating} size={14} />
        <Text variant="caption" tone="muted" className="flex-1">
          {[r.hall?.name, formatDate(r.created_at)].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Text variant="secondary" tone={hidden ? 'muted' : 'ink'}>
        {r.comment ?? t('feedback.noComment')}
      </Text>
      {hidden ? (
        <Text variant="caption" tone="muted">
          {t('admin.reports.hiddenNow')}
        </Text>
      ) : null}
      <View className="gap-1 rounded-input bg-surface-2 p-3" accessible>
        <Text variant="caption" className="font-semibold">
          {t('admin.reports.count', { count: r.reports.length })}
        </Text>
        {r.reports.slice(0, 3).map((rep, i) => (
          <Text key={i} variant="caption" tone="muted">
            {`“${rep.reason}” · ${formatDate(rep.created_at)}`}
          </Text>
        ))}
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button
            variant="secondary"
            label={t('admin.reports.keep')}
            disabled={busy || r.moderation_status === 'approved'}
            onPress={() => onModerate(r.id, 'approved')}
          />
        </View>
        <View className="flex-1">
          <Button
            variant="danger"
            label={t('admin.reports.hide')}
            loading={busy}
            disabled={hidden}
            onPress={() => onModerate(r.id, 'hidden')}
          />
        </View>
      </View>
    </View>
  );
});

/** Reported reviews (PRD §4.4, §7): hide the comment text; the rating always stays. */
export default function Reports() {
  const { t } = useTranslation();
  const c = useColors();
  const qc = useQueryClient();
  const [all, setAll] = useState(false);
  const reports = useQuery({ queryKey: adminKeys.reports, queryFn: reportedReviews });
  const moderate = useMutation({
    mutationFn: (v: { id: string; status: 'approved' | 'hidden' }) =>
      moderateReview(v.id, v.status),
    onSuccess: (_, v) =>
      toast(t(v.status === 'hidden' ? 'admin.reports.hidden' : 'admin.reports.kept')),
    onError: (err) => toast.error(errorMessage(err)),
    onSettled: () => qc.invalidateQueries({ queryKey: adminKeys.reports }),
  });
  // "Needs action" = reported and not hidden yet; a kept review stays reported until reviewed again.
  const items = useMemo(
    () => (reports.data ?? []).filter((r) => all || r.moderation_status !== 'hidden'),
    [reports.data, all],
  );

  return (
    <Screen>
      <TopBar title={t('admin.reports.title')} />
      <View accessibilityRole="tablist" className="mb-3 flex-row rounded-input bg-surface-2 p-1">
        {[false, true].map((on) => (
          <Pressable
            key={String(on)}
            accessibilityRole="tab"
            accessibilityState={{ selected: all === on }}
            onPress={() => setAll(on)}
            className={`min-h-11 flex-1 items-center justify-center rounded-badge ${all === on ? 'bg-surface' : ''}`}
          >
            <Text
              variant="secondary"
              className={all === on ? 'font-semibold' : ''}
              tone={all === on ? 'ink' : 'muted'}
            >
              {t(on ? 'admin.reports.all' : 'admin.reports.open')}
            </Text>
          </Pressable>
        ))}
      </View>
      <View className="-mx-gutter flex-1">
        <FlashList
          data={items}
          keyExtractor={(r) => r.id}
          extraData={moderate.variables?.id}
          renderItem={({ item }) => (
            <ReportCard
              r={item}
              busy={moderate.isPending && moderate.variables?.id === item.id}
              onModerate={(id, status) => moderate.mutate({ id, status })}
            />
          )}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          refreshControl={
            <RefreshControl
              refreshing={reports.isRefetching}
              onRefresh={() => void reports.refetch()}
              colors={[c.accent]}
              progressBackgroundColor={c.surface}
            />
          }
          ListEmptyComponent={
            reports.isPending ? (
              <Skeleton className="h-40 w-full" />
            ) : reports.isError ? (
              <EmptyState
                title={t('manage.loadFailed')}
                body={errorMessage(reports.error)}
                actionLabel={t('common.retry')}
                onAction={() => void reports.refetch()}
              />
            ) : (
              <EmptyState
                icon={<ShieldCheck color={c.accent} size={40} />}
                title={t('admin.reports.emptyTitle')}
              />
            )
          }
        />
      </View>
    </Screen>
  );
}
