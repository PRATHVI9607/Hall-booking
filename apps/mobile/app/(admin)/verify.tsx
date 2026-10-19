import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { FlashList } from '@shopify/flash-list';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import ClipboardCheck from 'lucide-react-native/icons/clipboard-check';
import { memo, useRef, useState } from 'react';
import { Alert, RefreshControl, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { adminKeys, type QueueHall, setHallStatus, verificationQueue } from '@/features/admin/api';
import { useHallPrivate } from '@/features/manage/hooks';
import { ReasonSheetContent } from '@/features/manage/reason-sheet';
import { useSignedUrl } from '@/features/payments/hooks';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { photoUrl } from '@/lib/photos';
import { useColors } from '@/theme/hooks';

const QueueCard = memo(function QueueCard({
  h,
  busy,
  onApprove,
  onReject,
}: {
  h: QueueHall;
  busy: boolean;
  onApprove: (h: QueueHall) => void;
  onReject: (h: QueueHall) => void;
}) {
  const { t } = useTranslation();
  const priv = useHallPrivate(h.id);
  const qr = useSignedUrl('payment-qr', priv.data?.upi_qr_path);
  // Admins compare the UPI payee name with the hall/manager before approving (legal terms).
  const [upiChecked, setUpiChecked] = useState(false);
  return (
    <View className="mb-3 gap-3 rounded-card border border-line bg-surface p-4">
      <View className="flex-row gap-2">
        {h.hall_photos.map((p) => (
          <Image
            key={p.thumb_path}
            source={{ uri: photoUrl(p.thumb_path) }}
            placeholder={p.blurhash ? { blurhash: p.blurhash } : undefined}
            contentFit="cover"
            style={{ flex: 1, height: 72, borderRadius: 12 }}
          />
        ))}
      </View>
      <View accessible className="gap-1">
        <Text className="font-semibold">{h.name}</Text>
        <Text variant="secondary" tone="muted">
          {[h.hall_type, [h.locality, h.city].filter(Boolean).join(', ')]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <Text variant="caption" tone="muted">
          {[
            t('admin.verify.capacity', { count: h.max_guests }),
            h.contact_phone,
            h.submitted_at
              ? t('admin.verify.submitted', { date: formatDate(h.submitted_at) })
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <View className="gap-2 rounded-input bg-surface-2 p-3">
        <Text variant="secondary" className="font-semibold">
          {t('admin.verify.upiTitle')}
        </Text>
        {priv.data ? (
          <>
            <Text variant="secondary" selectable>
              {t('admin.verify.upiLine', {
                upi: priv.data.upi_id ?? '–',
                payee: priv.data.upi_payee_name ?? '–',
              })}
            </Text>
            <Text variant="caption" tone="muted">
              {t('admin.verify.manager', { name: priv.data.manager_name })}
            </Text>
            {qr.data ? (
              <Image
                source={{ uri: qr.data }}
                cachePolicy="memory"
                contentFit="contain"
                style={{ width: 120, height: 120 }}
                accessibilityLabel={t('admin.verify.qrA11y', { name: h.name })}
              />
            ) : null}
          </>
        ) : (
          <Skeleton className="h-10 w-full" />
        )}
        <Checkbox
          checked={upiChecked}
          onChange={setUpiChecked}
          label={t('admin.verify.upiCheck')}
        />
        {upiChecked ? null : (
          <Text variant="caption" tone="muted">
            {t('admin.verify.upiCheckNeeded')}
          </Text>
        )}
      </View>
      <Button
        variant="ghost"
        label={t('admin.verify.view')}
        onPress={() => router.push(`/hall/${h.id}`)}
      />
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button
            variant="secondary"
            label={t('admin.verify.reject')}
            disabled={busy}
            onPress={() => onReject(h)}
          />
        </View>
        <View className="flex-1">
          <Button
            label={t('admin.verify.approve')}
            loading={busy}
            disabled={!upiChecked}
            onPress={() => onApprove(h)}
          />
        </View>
      </View>
    </View>
  );
});

/** Halls waiting for verification, oldest first (PRD §4.4). */
export default function VerifyQueue() {
  const { t } = useTranslation();
  const c = useColors();
  const qc = useQueryClient();
  const queue = useQuery({ queryKey: adminKeys.queue, queryFn: verificationQueue });
  const setStatus = useMutation({
    mutationFn: (v: { id: string; status: 'active' | 'rejected'; note: string }) =>
      setHallStatus(v.id, v.status, v.note),
    onSettled: () => qc.invalidateQueries({ queryKey: adminKeys.queue }),
  });
  const sheet = useRef<BottomSheetModal>(null);
  const [rejecting, setRejecting] = useState<QueueHall | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const approve = (h: QueueHall) =>
    Alert.alert(t('admin.verify.approveTitle'), t('admin.verify.approveBody', { name: h.name }), [
      { text: t('common.notNow'), style: 'cancel' },
      {
        text: t('admin.verify.approve'),
        onPress: () =>
          setStatus.mutate(
            { id: h.id, status: 'active', note: '' },
            {
              onSuccess: () => toast(t('admin.verify.approved', { name: h.name })),
              onError: (err) => toast.error(errorMessage(err)),
            },
          ),
      },
    ]);
  const reject = (h: QueueHall) => {
    setRejecting(h);
    setSheetError(null);
    sheet.current?.present();
  };

  return (
    <Screen>
      <TopBar title={t('admin.verify.title')} />
      <View className="-mx-gutter flex-1">
        <FlashList
          data={queue.data ?? []}
          keyExtractor={(h) => h.id}
          extraData={setStatus.variables?.id}
          renderItem={({ item }) => (
            <QueueCard
              h={item}
              busy={setStatus.isPending && setStatus.variables?.id === item.id}
              onApprove={approve}
              onReject={reject}
            />
          )}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          refreshControl={
            <RefreshControl
              refreshing={queue.isRefetching}
              onRefresh={() => void queue.refetch()}
              colors={[c.accent]}
              progressBackgroundColor={c.surface}
            />
          }
          ListEmptyComponent={
            queue.isPending ? (
              <Skeleton className="h-56 w-full" />
            ) : queue.isError ? (
              <EmptyState
                title={t('manage.loadFailed')}
                body={errorMessage(queue.error)}
                actionLabel={t('common.retry')}
                onAction={() => void queue.refetch()}
              />
            ) : (
              <EmptyState
                icon={<ClipboardCheck color={c.accent} size={40} />}
                title={t('admin.verify.emptyTitle')}
                body={t('admin.verify.emptyBody')}
              />
            )
          }
        />
      </View>
      <Sheet ref={sheet} onDismiss={() => setRejecting(null)}>
        <ReasonSheetContent
          title={t('admin.verify.rejectTitle')}
          body={rejecting ? t('admin.verify.rejectBody', { name: rejecting.name }) : undefined}
          label={t('admin.verify.note')}
          placeholder={t('admin.verify.notePlaceholder')}
          confirmLabel={t('admin.verify.reject')}
          danger
          maxLength={500}
          busy={setStatus.isPending}
          error={sheetError}
          onCancel={() => sheet.current?.dismiss()}
          onConfirm={(note) => {
            if (!rejecting) return;
            setStatus.mutate(
              { id: rejecting.id, status: 'rejected', note },
              {
                onSuccess: () => {
                  sheet.current?.dismiss();
                  toast(t('admin.verify.rejected'));
                },
                onError: (err) => setSheetError(errorMessage(err)),
              },
            );
          }}
        />
      </Sheet>
    </Screen>
  );
}
