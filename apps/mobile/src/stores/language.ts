import { getLocales } from 'expo-localization';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { kvStorage } from '@/lib/storage';

export const languages = ['en', 'kn', 'hi'] as const;
export type Language = (typeof languages)[number];

/** Each language in its own script, so people can find theirs whatever the current language. */
export const languageNames: Record<Language, string> = {
  en: 'English',
  kn: 'ಕನ್ನಡ',
  hi: 'हिन्दी',
};

/** Device language if we have it, else English. */
export function deviceLanguage(code: string | null | undefined): Language {
  return languages.find((l) => l === code) ?? 'en';
}

type LanguageState = {
  language: Language;
  setLanguage: (language: Language) => void;
};

/** Language choice (Profile → Language, Welcome). Applied to i18next in src/i18n/index.ts. */
export const useLanguageStore = create<LanguageState>()(
  persist(
    (set) => ({
      language: deviceLanguage(getLocales()[0]?.languageCode),
      setLanguage: (language) => set({ language }),
    }),
    { name: 'language', storage: createJSONStorage(() => kvStorage) },
  ),
);
