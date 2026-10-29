import * as Clipboard from 'expo-clipboard';
import Copy from 'lucide-react-native/icons/copy';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { useColors } from '@/theme/hooks';

/** Label + value with a Copy button (UPI ID, amount, booking code, UTR). */
export function CopyRow({
  label,
  value,
  copyValue = value,
  hint,
  large,
}: {
  label: string;
  value: string;
  /** What goes to the clipboard when it differs from what is shown (e.g. "7950.50"). */
  copyValue?: string;
  hint?: string;
  /** Big display text, for the amount under the QR. */
  large?: boolean;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const copy = () => {
    void Clipboard.setStringAsync(copyValue).then(() => toast(t('pay.copied', { label })));
  };
  return (
    <View className="flex-row items-center gap-3 border-b border-line py-2">
      <View className="flex-1 gap-0.5">
        <Text variant="caption" tone="muted">
          {label}
        </Text>
        <Text
          variant={large ? 'display' : undefined}
          className="font-semibold"
          selectable style={{ fontVariant: ['tabular-nums'] }}>
          {value}
        </Text>
        {hint ? (
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('pay.copyA11y', { label })}
        onPress={copy}
        className="h-12 flex-row items-center gap-1 rounded-input px-3"
      >
        <Copy color={c.accent} size={18} />
        <Text variant="secondary" tone="accent" className="font-semibold">
          {t('pay.copy')}
        </Text>
      </Pressable>
    </View>
  );
}
