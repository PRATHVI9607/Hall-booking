import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { ReasonSheetContent } from '@/features/manage/reason-sheet';
import { useAdminPaymentIssues, useResolveDispute } from '@/features/payments/hooks';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatINR } from '@/lib/format';
import { useColors } from '@/theme/hooks';

function Item({
  title,
  lines,
  children,
}: {
  title: string;
  lines: (string | null)[];
  children?: React.ReactNode;
}) {
  return (
    <View className="mb-3 gap-1 rounded-card border border-line bg-surface p-4">
      <Text className="font-semibold">{title}</Text>
      {lines.filter(Boolean).map((l, i) => (
        <Text key={i} variant="caption" tone="muted" selectable>
          {l}
        </Text>
      ))}
      {children}
    </View>
  );
}

/**
 * Payment issues (PRD §4.4, §6): payments the manager did not verify in time, open disputes
 * ("I paid but it was rejected", "refund not received") and refunds past their 7 days.
 */
export default function PaymentIssues() {
  const { t } = useTranslation();
  const c = useColors();
  const issues = useAdminPaymentIssues();
  const resolve = useResolveDispute();
  const sheet = useRef<BottomSheetModal>(null);
  const [resolving, setResolving] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const d = issues.data;
  const openBooking = (id: string) =>
    router.push({ pathname: '/manage/booking/[id]', params: { id } });

  return (
    <Screen>
      <TopBar title={t('admin.payments.title')} />
      {!d ? (
        issues.isError ? (
          <EmptyState
            title={t('manage.loadFailed')}
            body={errorMessage(issues.error)}
            actionLabel={t('common.retry')}
            onAction={() => void issues.refetch()}
          />
        ) : (
          <Skeleton className="h-40 w-full" />
        )
      ) : (
        <ScrollView
          className="-mx-gutter"
          contentContainerClassName="px-gutter pb-section"
          refreshControl={
            <RefreshControl
              refreshing={issues.isRefetching}
              onRefresh={() => void issues.refetch()}
              colors={[c.accent]}
            />
          }
        >
          <SectionHeader title={t('admin.payments.overdue')} />
          {d.overdue.length === 0 ? <Text tone="muted">{t('admin.payments.none')}</Text> : null}
          {d.overdue.map((p) => (
            <Item
              key={p.payment_id}
              title={`${p.booking_code} · ${p.hall_name}`}
              lines={[
                p.customer_name,
                t('admin.payments.overdueLine', {
                  amount: formatINR(p.amount_paise),
                  utr: p.utr,
                  date: formatDate(p.review_due_at),
                }),
              ]}
            >
              <Button
                variant="ghost"
                label={t('admin.payments.open')}
                onPress={() => openBooking(p.booking_id)}
              />
            </Item>
          ))}

          <SectionHeader title={t('admin.payments.disputes')} />
          {d.disputes.length === 0 ? <Text tone="muted">{t('admin.payments.none')}</Text> : null}
          {d.disputes.map((x) => (
            <Item
              key={x.id}
              title={`${x.booking_code} · ${x.hall_name}`}
              lines={[
                t(`admin.payments.disputeKind.${x.kind}`),
                `${x.customer_name}: “${x.note}”`,
                formatDate(x.created_at),
              ]}
            >
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <Button
                    variant="ghost"
                    label={t('admin.payments.open')}
                    onPress={() => openBooking(x.booking_id)}
                  />
                </View>
                <View className="flex-1">
                  <Button
                    variant="secondary"
                    label={t('admin.payments.resolve')}
                    onPress={() => {
                      setResolving(x.id);
                      setSheetError(null);
                      sheet.current?.present();
                    }}
                  />
                </View>
              </View>
            </Item>
          ))}

          <SectionHeader title={t('admin.payments.refunds')} />
          {d.refunds.length === 0 ? <Text tone="muted">{t('admin.payments.none')}</Text> : null}
          {d.refunds.map((r) => (
            <Item
              key={r.refund_id}
              title={`${r.booking_code} · ${r.hall_name}`}
              lines={[
                t('admin.payments.refundLine', {
                  amount: formatINR(r.amount_paise),
                  date: formatDate(r.due_by),
                }),
                r.customer_upi_id,
              ]}
            >
              <Button
                variant="ghost"
                label={t('admin.payments.open')}
                onPress={() => openBooking(r.booking_id)}
              />
            </Item>
          ))}
        </ScrollView>
      )}
      <Sheet ref={sheet} onDismiss={() => setResolving(null)}>
        <ReasonSheetContent
          title={t('admin.payments.resolveTitle')}
          body={t('admin.payments.resolveBody')}
          label={t('admin.payments.resolution')}
          confirmLabel={t('admin.payments.resolve')}
          maxLength={1000}
          busy={resolve.isPending}
          error={sheetError}
          onCancel={() => sheet.current?.dismiss()}
          onConfirm={(resolution) => {
            if (!resolving) return;
            resolve.mutate(
              { id: resolving, resolution },
              {
                onSuccess: () => {
                  sheet.current?.dismiss();
                  toast(t('admin.payments.resolved'));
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
