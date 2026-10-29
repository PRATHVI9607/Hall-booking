import { View } from 'react-native';

import { Chip } from '@/components/ui/chip';
import { languageNames, languages, useLanguageStore } from '@/stores/language';

/** English / ಕನ್ನಡ / हिन्दी chips; applies instantly (the store drives i18next). */
export function LanguageSwitch() {
  const { language, setLanguage } = useLanguageStore();
  return (
    <View className="flex-row flex-wrap gap-2">
      {languages.map((l) => (
        <Chip
          key={l}
          label={languageNames[l]}
          selected={language === l}
          onPress={() => setLanguage(l)}
        />
      ))}
    </View>
  );
}
