import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/text';
import type { CancellationTier } from '@/features/halls/types';

type Translate = (key: string, options?: Record<string, unknown>) => string;

function duration(hours: number, t: Translate): string {
  return hours % 24 === 0
    ? t('policy.days', { count: hours / 24 })
    : t('policy.hours', { count: hours });
}

/** Tiers in plain words, longest notice first: [{ when, refund }]. */
export function describeTiers(
  tiers: CancellationTier[],
  t: Translate,
): { when: string; refund: string }[] {
  const sorted = [...tiers].sort((a, b) => b.min_hours_before - a.min_hours_before);
  return sorted.map((tier, i) => {
    const upper = sorted[i - 1]?.min_hours_before;
    const lower = tier.min_hours_before;
    const when =
      upper === undefined
        ? lower === 0
          ? t('policy.anyTime')
          : t('policy.orMore', { duration: duration(lower, t) })
        : lower === 0
          ? t('policy.lessThan', { duration: duration(upper, t) })
          : t('policy.between', { from: duration(lower, t), to: duration(upper, t) });
    const refund =
      tier.refund_pct === 100
        ? t('policy.fullRefund')
        : tier.refund_pct === 0
          ? t('policy.noRefund')
          : t('policy.partRefund', { pct: tier.refund_pct });
    return { when, refund };
  });
}

/** Cancellation policy table (PRD §4.2, §6.7). */
export function CancellationTiers({ tiers }: { tiers: CancellationTier[] }) {
  const { t } = useTranslation();
  const rows = describeTiers(tiers, t);
  return (
    <View className="gap-2">
      <View className="overflow-hidden rounded-input border border-line">
        {rows.map((row, i) => (
          <View
            key={row.when}
            accessible
            accessibilityLabel={`${row.when}: ${row.refund}`}
            className={`flex-row gap-3 px-3 py-2.5 ${i > 0 ? 'border-t border-line' : ''}`}
          >
            <Text variant="secondary" className="flex-1">
              {row.when}
            </Text>
            <Text variant="secondary" className="font-semibold">
              {row.refund}
            </Text>
          </View>
        ))}
      </View>
      <Text variant="caption" tone="muted">
        {t('policy.footnote')}
      </Text>
    </View>
  );
}
