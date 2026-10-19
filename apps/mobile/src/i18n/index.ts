import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './en.json';

// English only in v1 (PRD §12.1). Resources are bundled and init is synchronous: no backend,
// no detector plugin, nothing to await before first render.
const supported = ['en'];
const deviceLanguage = getLocales()[0]?.languageCode ?? 'en';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: supported.includes(deviceLanguage) ? deviceLanguage : 'en',
  fallbackLng: 'en',
  initAsync: false,
  interpolation: { escapeValue: false },
});

export default i18n;
