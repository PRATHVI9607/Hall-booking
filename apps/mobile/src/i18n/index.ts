import { setDateLocale } from '@mantapa/shared';
import { hi as dateHi } from 'date-fns/locale/hi';
import { kn as dateKn } from 'date-fns/locale/kn';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

import { type Language, useLanguageStore } from '@/stores/language';

import en from './en.json';
import hi from './hi.json';
import kn from './kn.json';

const dateLocales = { en: undefined, kn: dateKn, hi: dateHi } as const;

// Resources are bundled and init is synchronous: no backend, no detector plugin, nothing to
// await before first render. The language store (MMKV, sync) holds the choice.
const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, kn: { translation: kn }, hi: { translation: hi } },
  lng: useLanguageStore.getState().language,
  fallbackLng: 'en',
  initAsync: false,
  interpolation: { escapeValue: false },
});

function apply(language: Language) {
  setDateLocale(dateLocales[language]);
  void i18n.changeLanguage(language);
}
apply(useLanguageStore.getState().language);
useLanguageStore.subscribe((s, prev) => {
  if (s.language !== prev.language) apply(s.language);
});

export default i18n;
