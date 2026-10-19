import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { formatINR } from '@/lib/format';

import type { CancellationQuote } from './types';

type Props = {
  quote: CancellationQuote | undefined;
  quoteError: string | null;
  reason: string;
  onReason: (reason: string) => void;
  /** Asked only when a refund is actually due (quote.needs_upi). */
  refundUpi: string;
  onRefundUpi: (upi: string) => void;
  onConfirm: () => void;
  onKeep: () => void;
  busy: boolean;
  error: string | null;
};

/** Shows the exact refund from quote_cancellation before the user confirms (PRD §4.2, §6.7). */
export function CancelSheetContent({
  quote,
  quoteError,
  reason,
  onReason,
  refundUpi,
  onRefundUpi,
  onConfirm,
  onKeep,
  busy,
  error,
}: Props) {
  const { t } = useTranslation();
  const refund = !quote
    ? null
    : quote.paid_paise === 0
      ? t('cancel.nothingPaid')
      : quote.refund_paise > 0
        ? t('cancel.refund', {
            refund: formatINR(quote.refund_paise),
            pct: quote.refund_pct,
            paid: formatINR(quote.paid_paise),
          })
        : t('cancel.noRefund', { paid: formatINR(quote.paid_paise) });

  return (
    <View className="gap-4 pt-2">
      <Text variant="heading" accessibilityRole="header">
        {t('cancel.title')}
      </Text>
      {quoteError ? (
        <Text tone="danger">{quoteError}</Text>
      ) : !quote ? (
        <Skeleton className="h-12 w-full" />
      ) : !quote.cancellable ? (
        <Text>{t('cancel.notCancellable')}</Text>
      ) : (
        <>
          <View
            className="rounded-input bg-surface-2 p-3"
            accessible
            accessibilityLiveRegion="polite"
          >
            <Text className="font-semibold">{refund}</Text>
            {quote.refund_paise > 0 ? (
              <Text variant="caption" tone="muted">
                {t('cancel.refundTiming')}
              </Text>
            ) : null}
          </View>
          {quote.needs_upi ? (
            <Input
              label={t('cancel.upi')}
              value={refundUpi}
              onChangeText={onRefundUpi}
              placeholder={t('cancel.upiPlaceholder')}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              maxLength={320}
            />
          ) : null}
          <Input
            label={t('cancel.reason')}
            value={reason}
            onChangeText={onReason}
            maxLength={500}
            placeholder={t('cancel.reasonPlaceholder')}
          />
        </>
      )}
      {error ? (
        <Text variant="secondary" tone="danger" accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      <View className="gap-2">
        {quote?.cancellable ? (
          <Button variant="danger" label={t('cancel.confirm')} onPress={onConfirm} loading={busy} />
        ) : null}
        <Button variant="secondary" label={t('cancel.keep')} onPress={onKeep} disabled={busy} />
      </View>
    </View>
  );
}
