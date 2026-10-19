import Info from 'lucide-react-native/icons/info';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import Phone from 'lucide-react-native/icons/phone';
import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SectionHeader } from '@/components/ui/section-header';
import { Text } from '@/components/ui/text';
import { whatsappLink } from '@/features/halls/format';
import { formatDate, formatINR, formatTimeRange } from '@/lib/format';
import { useColors } from '@/theme/hooks';

import type { ManagerBookingDetail } from './api';

/** The customer's phone is shown only for confirmed/completed bookings (PRD §3, F21). */
export const PHONE_VISIBLE = new Set(['confirmed', 'completed']);

/** Advance the manager confirmed (UPI proof checked, or recorded at the counter). */
export function advanceReceived(b: ManagerBookingDetail): number {
  return b.payments
    .filter((p) => p.status === 'confirmed')
    .reduce((sum, p) => sum + p.amount_paise, 0);
}

function Row({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'muted' | 'accent' | 'warn';
}) {
  return (
    <View
      className="flex-row justify-between gap-3 py-1"
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <Text variant="secondary" tone="muted" className="flex-1">
        {label}
      </Text>
      <Text
        variant="secondary"
        tone={tone ?? 'ink'}
        className="font-semibold"
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {value}
      </Text>
    </View>
  );
}

/** Read-only body of the manager booking detail (actions live in the screen). */
export function ManagerBookingView({ b }: { b: ManagerBookingDetail }) {
  const { t } = useTranslation();
  const c = useColors();
  const tz = b.timezone;
  const phone = PHONE_VISIBLE.has(b.status) ? b.contact_phone : null;
  const received = advanceReceived(b);

  return (
    <View className="gap-4">
      <Card className="gap-2">
        <Badge kind="booking" status={b.status} />
        {b.walk_in ? (
          <Text variant="caption" tone="muted">
            {t('mbooking.walkIn')}
          </Text>
        ) : null}
        <Text variant="heading">{formatDate(b.starts_at, tz)}</Text>
        <Text variant="secondary" style={{ fontVariant: ['tabular-nums'] }}>
          {formatTimeRange(b.starts_at, b.ends_at, tz)}
        </Text>
        <Text variant="secondary" tone="muted">
          {t('booking.eventSummary', { type: b.event_type, count: b.guest_count })}
        </Text>
        <Text variant="caption" tone="muted" selectable>
          {[b.hall_name, t('booking.idLine', { code: b.code })].filter(Boolean).join(' · ')}
        </Text>
      </Card>

      {b.cancel_reason && (b.status === 'cancelled' || b.status === 'rejected') ? (
        <Text variant="secondary" tone="muted">
          {t('booking.reason', { reason: b.cancel_reason })}
        </Text>
      ) : null}

      <SectionHeader title={t('mbooking.customer')} />
      <Card className="gap-2">
        <Text className="font-semibold">{b.contact_name}</Text>
        {phone ? (
          <>
            <Text variant="secondary" selectable style={{ fontVariant: ['tabular-nums'] }}>
              {phone}
            </Text>
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  variant="secondary"
                  label={t('mbooking.call')}
                  accessibilityLabel={t('mbooking.callName', { name: b.contact_name })}
                  icon={<Phone color={c.ink} size={18} />}
                  onPress={() => void Linking.openURL(`tel:${phone}`)}
                />
              </View>
              <View className="flex-1">
                <Button
                  variant="secondary"
                  label={t('mbooking.whatsapp')}
                  icon={<MessageCircle color={c.ink} size={18} />}
                  onPress={() =>
                    void Linking.openURL(
                      whatsappLink(phone, t('mbooking.whatsappText', { code: b.code })),
                    )
                  }
                />
              </View>
            </View>
          </>
        ) : (
          <View className="flex-row gap-2" accessible>
            <Info color={c['ink-muted']} size={16} />
            <Text variant="caption" tone="muted" className="flex-1">
              {t('mbooking.phoneHidden')}
            </Text>
          </View>
        )}
        {b.notes ? (
          <Text variant="secondary">{t('requests.notes', { notes: b.notes })}</Text>
        ) : null}
      </Card>

      <SectionHeader title={t('booking.paymentTitle')} />
      <Card>
        <Row label={t('price.total')} value={formatINR(b.total_paise)} />
        <Row
          label={t('mbooking.advanceReceived')}
          value={received > 0 ? formatINR(received) : t('mbooking.notYet')}
          tone={received > 0 ? 'accent' : 'muted'}
        />
        <Row
          label={t('mbooking.balance')}
          value={
            b.balance_paise === 0
              ? t('mbooking.noBalance')
              : b.balance_paid
                ? t('mbooking.balancePaid', { amount: formatINR(b.balance_paise) })
                : formatINR(b.balance_paise)
          }
          tone={b.balance_paise > 0 && !b.balance_paid ? 'warn' : 'muted'}
        />
        {b.balance_due_at && b.balance_paise > 0 && !b.balance_paid ? (
          <Row label={t('mbooking.balanceDue')} value={formatDate(b.balance_due_at, tz)} />
        ) : null}
        {b.payments.map((p) => (
          <Text key={p.id} variant="caption" tone="muted" className="pt-1" selectable>
            {[
              t('booking.paymentLine', {
                method: t(`booking.method.${p.method}`),
                amount: formatINR(p.amount_paise),
                status: t(`paymentStatus.${p.status}`),
              }),
              p.utr ? t('booking.utrLine', { utr: p.utr }) : null,
              p.reject_reason,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        ))}
        {b.refunds.map((r) => (
          <Text key={r.id} variant="caption" tone="muted" className="pt-1" selectable>
            {[
              t('refunds.statusLine', {
                amount: formatINR(r.amount_paise),
                status: t(`refundStatus.${r.status}`),
              }),
              r.refund_utr ? t('booking.utrLine', { utr: r.refund_utr }) : null,
              r.method === 'cash' ? t('booking.refundCash') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        ))}
        {b.issue_kind ? (
          <Text variant="caption" tone="warn" className="pt-1">
            {t('mbooking.issueLine', {
              kind: t(b.issue_kind === 'no_show' ? 'mbooking.noShow' : 'mbooking.issueKind'),
              note: b.issue_note ?? '',
            })}
          </Text>
        ) : null}
      </Card>
    </View>
  );
}
