import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './locales/en.json';
import es from './locales/es.json';

export const LOCALES = ['es', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

/** The phone's first language we support, else Spanish. */
function deviceLocale(): Locale {
  for (const { languageCode } of getLocales()) {
    if (LOCALES.includes(languageCode as Locale)) return languageCode as Locale;
  }
  return 'es';
}

void i18n.use(initReactI18next).init({
  resources: { es: { translation: es }, en: { translation: en } },
  lng: deviceLocale(),
  supportedLngs: LOCALES,
  fallbackLng: 'es',
  interpolation: { escapeValue: false },
});

export default i18n;
