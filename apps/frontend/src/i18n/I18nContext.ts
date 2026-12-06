import { createContext, useContext } from 'react';
import {
  DEFAULT_LANGUAGE,
  LANGUAGES,
  localeFor,
  translatorFor,
  type Language,
  type Translate,
} from './translate';

export const LANGUAGE_STORAGE_KEY = 'ev-charging-language';

export function readStoredLanguage(): Language {
  try {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return LANGUAGES.find((language) => language === stored) ?? DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export interface I18nState {
  language: Language;
  locale: string;
  t: Translate;
  setLanguage: (language: Language) => void;
}

// Without a provider the page is Polish, which is also the default of the app.
export const I18nContext = createContext<I18nState>({
  language: DEFAULT_LANGUAGE,
  locale: localeFor(DEFAULT_LANGUAGE),
  t: translatorFor(DEFAULT_LANGUAGE),
  setLanguage: () => undefined,
});

export const useI18n = () => useContext(I18nContext);
