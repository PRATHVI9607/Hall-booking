import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { FlashList } from '@shopify/flash-list';
import ClipboardCheck from 'lucide-react-native/icons/clipboard-check';
import { useCallback, useMemo, useRef, useState } from 'react';
import { RefreshControl, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { openManagerBooking } from '@/features/manage/booking-row';
import {
  useApproveBooking,
  useMyHallIds,
  usePendingRequests,
  useRefetchOnFocus,
  useRejectBooking,
} from '@/features/manage/hooks';
import { NoHalls } from '@/features/manage/no-halls';
import { PaymentVerifyList, toVerifyItem } from '@/features/manage/payment-verify';
import { ReasonSheetContent } from '@/features/manage/reason-sheet';
import { RequestCard } from '@/features/manage/request-card';
import { usePaymentsToVerify } from '@/features/payments/hooks';
import type { ManagerBooking } from '@/features/manage/types';
import { errorMessage } from '@/lib/errors';
import { useIsOnline } from '@/lib/network';
import { useNow } from '@/lib/use-now';
import { useColors } from '@/theme/hooks';

/** Approval-mode requests, most urgent first (PRD §4.3). Decline needs a reason. */
export default function Requests() {
  const { t } = useTranslation();
  const c = useColors();
  const online = useIsOnline();
  const now = useNow(30_000);
  const { halls, ids } = useMyHallIds();
  const requests = usePendingRequests(ids);
  const payments = usePaymentsToVerify(ids);
  const approve = useApproveBooking();
  const reject = useRejectBooking();
  const sheet = useRef<BottomSheetModal>(null);
  const [declining, setDeclining] = useState<ManagerBooking | null>(null);
  const [declineError, setDeclineError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState<string | null>(null);
  useRefetchOnFocus(() => Promise.all([requests.refetch(), payments.refetch()]));

  const tzByHall = useMemo(
    () => new Map((halls.data ?? []).map((h) => [h.id, h.timezone])),
    [halls.data],
  );
  const items = useMemo(
    () => (requests.data ?? []).filter((b) => !b.expires_at || Date.parse(b.expires_at) > now),
    [requests.data, now],
  );

  const onAccept = useCallback(
    (b: ManagerBooking) => {
      if (!online) return void toast.error(errorMessage('NETWORK_OFFLINE'));
      setAccepting(b.id);
      approve.mutate(b.id, {
        onSuccess: () => toast(t('requests.accepted', { name: b.contact_name })),
        onError: (err) => toast.error(errorMessage(err)),
        onSettled: () => setAccepting(null),
      });
    },
    [approve, online, t],
  );
  const onDecline = useCallback((b: ManagerBooking) => {
    setDeclining(b);
    setDeclineError(null);
    sheet.current?.present();
  }, []);

  const many = ids.length > 1;
  const verifyItems = (payments.data ?? []).map((p) =>
    toVerifyItem(p, tzByHall.get(p.b.hall_id) ?? 'Asia/Kolkata'),
  );
  const title = (
    <Text variant="title" accessibilityRole="header" className="pb-3 pt-2">
      {t('tabs.requests')}
    </Text>
  );

  if (halls.isPending) {
    return (
      <Screen>
        {title}
        <Skeleton className="mb-3 h-48 w-full" />
        <Skeleton className="h-48 w-full" />
      </Screen>
    );
  }
  if (!ids.length) {
    return (
      <Screen>
        {title}
        <NoHalls error={halls.error} onRetry={() => void halls.refetch()} />
      </Screen>
    );
  }

  return (
    <Screen>
      {title}
      <View className="-mx-gutter flex-1">
        <FlashList
          data={items}
          keyExtractor={(b) => b.id}
          extraData={{ now, accepting }}
          renderItem={({ item }) => (
            <RequestCard
              b={item}
              timezone={tzByHall.get(item.hall_id) ?? 'Asia/Kolkata'}
              now={now}
              showHall={many}
              accepting={accepting === item.id}
              onAccept={onAccept}
              onDecline={onDecline}
              onOpen={openManagerBooking}
            />
          )}
          ListHeaderComponent={
            verifyItems.length ? (
              <View>
                <SectionHeader title={t('requests.paymentsTitle')} />
                <View className="pt-2">
                  <PaymentVerifyList items={verifyItems} now={now} />
                </View>
                <SectionHeader title={t('requests.requestsTitle')} />
                <View className="pt-2" />
              </View>
            ) : null
          }
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          refreshControl={
            <RefreshControl
              refreshing={requests.isRefetching}
              onRefresh={() => void Promise.all([requests.refetch(), payments.refetch()])}
              colors={[c.accent]}
              progressBackgroundColor={c.surface}
            />
          }
          ListEmptyComponent={
            requests.isPending ? (
              <View className="gap-3">
                <Skeleton className="h-48 w-full" />
              </View>
            ) : requests.isError ? (
              <EmptyState
                title={t('manage.loadFailed')}
                body={errorMessage(requests.error)}
                actionLabel={t('common.retry')}
                onAction={() => void requests.refetch()}
              />
            ) : (
              <EmptyState
                icon={<ClipboardCheck color={c.accent} size={40} />}
                title={t('requests.emptyTitle')}
                body={t('requests.emptyBody')}
              />
            )
          }
        />
      </View>
      <Sheet ref={sheet} onDismiss={() => setDeclining(null)}>
        <ReasonSheetContent
          title={t('requests.declineTitle')}
          body={
            declining
              ? t('requests.declineBody', { name: declining.contact_name, code: declining.code })
              : undefined
          }
          label={t('requests.reason')}
          placeholder={t('requests.reasonPlaceholder')}
          suggestions={[
            t('requests.reasonBooked'),
            t('requests.reasonType'),
            t('requests.reasonGuests'),
          ]}
          confirmLabel={t('requests.declineConfirm')}
          danger
          maxLength={500}
          busy={reject.isPending}
          error={declineError}
          onCancel={() => sheet.current?.dismiss()}
          onConfirm={(reason) => {
            if (!declining) return;
            if (!online) return setDeclineError(errorMessage('NETWORK_OFFLINE'));
            reject.mutate(
              { id: declining.id, reason },
              {
                onSuccess: () => {
                  sheet.current?.dismiss();
                  toast(t('requests.declined'));
                },
                onError: (err) => setDeclineError(errorMessage(err)),
              },
            );
          }}
        />
      </Sheet>
    </Screen>
  );
}
