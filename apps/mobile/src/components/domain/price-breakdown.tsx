import type { Quote } from '@mantapa/shared';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Divider } from '@/components/ui/divider';
import { Text } from '@/components/ui/text';
import { formatDate, formatINR } from '@/lib/format';

type RowProps = {
  label: string;
  amount: string;
  strong?: boolean;
  accent?: boolean;
  note?: string;
};

function Row({ label, amount, strong, accent, note }: RowProps) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${amount}${note ? `. ${note}` : ''}`}
      className="py-1"
    >
      <View className="flex-row items-baseline justify-between gap-4">
        <Text
          className={`flex-1 ${strong ? 'font-semibold' : ''}`}
          tone={accent ? 'accent' : 'ink'}
        >
          {label}
        </Text>
        <Text
          className={strong ? 'font-semibold' : ''}
          tone={accent ? 'accent' : 'ink'}
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {amount}
        </Text>
      </View>
      {note ? (
        <Text variant="caption" tone="muted">
          {note}
        </Text>
      ) : null}
    </View>
  );
}

type PriceBreakdownProps = {
  /** compute_quote() output or a booking's price_snapshot, rendered exactly as given. */
  quote: Quote;
  timezone: string;
  /** 'quote' before paying ("Advance due now"); 'booking' afterwards ("Advance"). */
  context?: 'quote' | 'booking';
};

/** Itemised price (PRD §4.2 Review & pay, G5): every amount comes from the server quote. */
export function PriceBreakdown({ quote, timezone, context = 'quote' }: PriceBreakdownProps) {
  const { t } = useTranslation();
  const percent = Number(quote.tax.percent);
  return (
    <View>
      {quote.items.map((item) => (
        <Row key={item.code} label={item.label} amount={formatINR(item.amount)} />
      ))}
      {quote.discount > 0 ? (
        <Row label={t('price.discount')} amount={formatINR(-quote.discount)} />
      ) : null}
      {quote.tax.amount > 0 || percent > 0 ? (
        <Row label={t('price.tax', { percent })} amount={formatINR(quote.tax.amount)} />
      ) : null}
      <Divider className="my-2" />
      <Row label={t('price.total')} amount={formatINR(quote.total)} strong />
      <Row
        label={t(context === 'quote' ? 'price.advanceNow' : 'price.advance')}
        amount={formatINR(quote.advance)}
        strong
        accent={context === 'quote'}
      />
      {quote.balance > 0 ? (
        <Row
          label={t('price.balance')}
          amount={formatINR(quote.balance)}
          note={[
            quote.balance_due_at
              ? t('price.balanceDue', { date: formatDate(quote.balance_due_at, timezone) })
              : null,
            t('price.payAtHall'),
          ]
            .filter(Boolean)
            .join(' · ')}
        />
      ) : null}
      {quote.deposit.amount > 0 && quote.deposit.collect !== 'none' ? (
        <Row
          label={t('price.deposit')}
          amount={formatINR(quote.deposit.amount)}
          note={t('price.depositAtHall')}
        />
      ) : null}
    </View>
  );
}
