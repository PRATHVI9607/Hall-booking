import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TopBar } from '@/components/ui/top-bar';
import { legalDocs } from '@/features/legal/content.generated';
import { inlineParts, parseLegal } from '@/features/legal/parse';

function Inline({ text }: { text: string }) {
  return inlineParts(text).map((p, i) =>
    p.bold ? (
      <Text key={i} variant="secondary" className="font-semibold">
        {p.text}
      </Text>
    ) : (
      p.text
    ),
  );
}

/** Terms and Privacy, rendered from docs/legal/*.md (bundled by scripts/gen-legal.mjs). */
export default function Legal() {
  const { t, i18n } = useTranslation();
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const kind = doc === 'privacy' ? 'privacy' : 'terms';
  const blocks = useMemo(() => parseLegal(legalDocs[kind]), [kind]);
  return (
    <Screen scroll className="gap-3 pb-section">
      <TopBar title={t(`legal.${kind}`)} />
      {i18n.language !== 'en' ? (
        <Text variant="secondary" tone="muted">
          {t('legal.englishNote')}
        </Text>
      ) : null}
      {blocks.map((b, i) => {
        if (b.type === 'heading') {
          return (
            <Text
              key={i}
              variant={b.level === 2 ? 'heading' : 'body'}
              accessibilityRole="header"
              className={b.level === 2 ? 'mt-3' : 'mt-1 font-semibold'}
            >
              {b.text}
            </Text>
          );
        }
        if (b.type === 'list') {
          return (
            <View key={i} className="gap-1.5">
              {b.items.map((item, j) => (
                <View key={j} className="flex-row gap-2 pl-2">
                  <Text variant="secondary">{b.ordered ? `${j + 1}.` : '•'}</Text>
                  <Text variant="secondary" className="flex-1">
                    <Inline text={item} />
                  </Text>
                </View>
              ))}
            </View>
          );
        }
        return (
          <Text key={i} variant="secondary">
            <Inline text={b.text} />
          </Text>
        );
      })}
    </Screen>
  );
}
