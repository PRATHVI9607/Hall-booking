import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery } from '@tanstack/react-query';
import FileClock from 'lucide-react-native/icons/file-clock';
import { memo, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TopBar } from '@/components/ui/top-bar';
import { AUDIT_PAGE, adminKeys, auditPage, type AuditRow, changedKeys } from '@/features/admin/api';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatTime } from '@/lib/format';
import { useColors } from '@/theme/hooks';

/** Audited tables (triggers in *_triggers.sql). */
const ENTITIES = [
  'halls',
  'slot_rules',
  'date_overrides',
  'hall_blocks',
  'bookings',
  'payments',
  'refunds',
  'reviews',
  'profiles',
  'app_config',
] as const;

const short = (v: unknown) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
};

const AuditItem = memo(function AuditItem({ row }: { row: AuditRow }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const keys = changedKeys(row);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${row.table_name} ${row.action}, ${formatDate(row.at)} ${formatTime(row.at)}`}
      onPress={() => setOpen((o) => !o)}
      className="mb-2 gap-1 rounded-card border border-line bg-surface p-3"
    >
      <View className="flex-row justify-between gap-2">
        <Text variant="secondary" className="font-semibold">
          {`${row.table_name} · ${row.action.toLowerCase()}`}
        </Text>
        <Text variant="caption" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
          {`${formatDate(row.at)}, ${formatTime(row.at)}`}
        </Text>
      </View>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {[
          t('admin.audit.row', { id: row.row_id.slice(0, 8) }),
          row.actor
            ? t('admin.audit.actor', { id: row.actor.slice(0, 8) })
            : t('admin.audit.system'),
          keys.length ? keys.slice(0, 4).join(', ') : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {open
        ? keys.map((k) => (
            <Text key={k} variant="caption" selectable>
              {`${k}: ${short(row.old_data?.[k] ?? null)} → ${short(row.new_data?.[k] ?? null)}`}
            </Text>
          ))
        : null}
    </Pressable>
  );
});

/** Audit log, newest first, filtered by entity, 30 per page (PRD §4.4, §14.1). */
export default function Audit() {
  const { t } = useTranslation();
  const c = useColors();
  const [table, setTable] = useState<string | null>(null);
  const log = useInfiniteQuery({
    queryKey: adminKeys.audit(table),
    queryFn: ({ pageParam }) => auditPage(table, pageParam),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => (last.length === AUDIT_PAGE ? last.at(-1)!.id : undefined),
  });
  const rows = useMemo(() => log.data?.pages.flat() ?? [], [log.data]);

  return (
    <Screen>
      <TopBar title={t('admin.audit.title')} />
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 pb-3"
        >
          <Chip label={t('admin.audit.all')} selected={!table} onPress={() => setTable(null)} />
          {ENTITIES.map((e) => (
            <Chip key={e} label={e} selected={table === e} onPress={() => setTable(e)} />
          ))}
        </ScrollView>
      </View>
      <View className="-mx-gutter flex-1">
        <FlashList
          data={rows}
          keyExtractor={(r) => String(r.id)}
          renderItem={({ item }) => <AuditItem row={item} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (log.hasNextPage && !log.isFetchingNextPage) void log.fetchNextPage();
          }}
          ListFooterComponent={log.isFetchingNextPage ? <Skeleton className="h-16 w-full" /> : null}
          refreshControl={
            <RefreshControl
              refreshing={log.isRefetching && !log.isFetchingNextPage}
              onRefresh={() => void log.refetch()}
              colors={[c.accent]}
              progressBackgroundColor={c.surface}
            />
          }
          ListEmptyComponent={
            log.isPending ? (
              <View className="gap-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </View>
            ) : log.isError ? (
              <EmptyState
                title={t('manage.loadFailed')}
                body={errorMessage(log.error)}
                actionLabel={t('common.retry')}
                onAction={() => void log.refetch()}
              />
            ) : (
              <EmptyState
                icon={<FileClock color={c['ink-muted']} size={36} />}
                title={t('admin.audit.empty')}
              />
            )
          }
        />
      </View>
    </Screen>
  );
}
