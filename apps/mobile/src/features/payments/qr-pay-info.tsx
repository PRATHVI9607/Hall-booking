import { formatINR, upiAmount } from '@mantapa/shared';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { CopyRow } from './copy-row';
import type { PaymentDetails } from './api';

/** Exact amount + booking code shown right under the manager's QR. Values come from the server. */
export function QrPayInfo({ d }: { d: Pick<PaymentDetails, 'amount_paise' | 'booking_code'> }) {
  const { t } = useTranslation();
  return (
    <View className="w-full">
      <CopyRow
        large
        label={t('pay.amount')}
        value={t('pay.payAmount', { price: formatINR(d.amount_paise) })}
        copyValue={upiAmount(d.amount_paise)}
      />
      <CopyRow label={t('pay.note')} value={d.booking_code} hint={t('pay.noteHint')} />
    </View>
  );
}
