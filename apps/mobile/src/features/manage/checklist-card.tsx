import CircleCheck from 'lucide-react-native/icons/circle-check';
import CircleDashed from 'lucide-react-native/icons/circle-dashed';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/text';
import { useColors } from '@/theme/hooks';

import type { CheckItem, StepKey } from './checklist';

/** "Before you submit": each item done or not, with a jump to the step that fixes it. */
export function ChecklistCard({
  items,
  onFix,
}: {
  items: CheckItem[];
  onFix: (step: StepKey) => void;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const missing = items.filter((i) => !i.ok).length;
  return (
    <View className="gap-1 rounded-card border border-line bg-surface p-4">
      <Text variant="heading" accessibilityRole="header">
        {missing === 0 ? t('checklist.ready') : t('checklist.title', { count: missing })}
      </Text>
      {items.map((item) => (
        <Pressable
          key={item.key}
          accessibilityRole={item.ok ? 'text' : 'button'}
          accessibilityLabel={`${t(`checklist.item.${item.key}`)}, ${t(item.ok ? 'checklist.done' : 'checklist.todo')}`}
          disabled={item.ok}
          onPress={() => onFix(item.step)}
          className="min-h-12 flex-row items-center gap-3"
        >
          {item.ok ? (
            <CircleCheck color={c.accent} size={20} />
          ) : (
            <CircleDashed color={c.warn} size={20} />
          )}
          <Text variant="secondary" className="flex-1" tone={item.ok ? 'muted' : 'ink'}>
            {t(`checklist.item.${item.key}`)}
          </Text>
          {item.ok ? null : (
            <Text variant="secondary" tone="accent" className="font-semibold">
              {t('checklist.fix')}
            </Text>
          )}
        </Pressable>
      ))}
    </View>
  );
}
