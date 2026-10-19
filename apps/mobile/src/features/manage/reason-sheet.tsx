import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';

type Props = {
  title: string;
  body?: ReactNode;
  label: string;
  placeholder?: string;
  /** One-tap reasons that fill the field. */
  suggestions?: string[];
  confirmLabel: string;
  danger?: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  maxLength?: number;
};

/**
 * Sheet body for actions that need a written reason (decline, cancel, block, flag, reject
 * hall). The confirm button does nothing until a reason is entered (the RPCs require one).
 */
export function ReasonSheetContent({
  title,
  body,
  label,
  placeholder,
  suggestions,
  confirmLabel,
  danger = false,
  busy,
  error,
  onConfirm,
  onCancel,
  maxLength = 300,
}: Props) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const confirm = () => {
    if (!reason.trim()) return setMissing(true);
    onConfirm(reason.trim());
  };
  return (
    <View className="gap-4 pt-2">
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      {typeof body === 'string' ? <Text tone="muted">{body}</Text> : body}
      {suggestions?.length ? (
        <View className="flex-row flex-wrap gap-2">
          {suggestions.map((s) => (
            <Chip
              key={s}
              label={s}
              selected={reason === s}
              onPress={() => {
                setReason(s);
                setMissing(false);
              }}
            />
          ))}
        </View>
      ) : null}
      <Input
        label={label}
        value={reason}
        onChangeText={(v) => {
          setReason(v);
          if (v.trim()) setMissing(false);
        }}
        placeholder={placeholder}
        maxLength={maxLength}
        multiline
        error={missing ? t('validation.reasonRequired') : undefined}
      />
      {error ? (
        <Text variant="secondary" tone="danger" accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      <View className="gap-2">
        <Button
          variant={danger ? 'danger' : 'primary'}
          label={confirmLabel}
          loading={busy}
          onPress={confirm}
        />
        <Button variant="secondary" label={t('common.notNow')} onPress={onCancel} disabled={busy} />
      </View>
    </View>
  );
}
