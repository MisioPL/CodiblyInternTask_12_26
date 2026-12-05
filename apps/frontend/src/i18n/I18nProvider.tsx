import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { I18nContext, LANGUAGE_STORAGE_KEY, readStoredLanguage } from './I18nContext';
import { localeFor, translatorFor, type Language } from './translate';

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(readStoredLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const value = useMemo(() => {
    const setLanguage = (next: Language) => {
      setLanguageState(next);
      try {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
      } catch {
        // The choice then only lasts until the page is closed.
      }
    };
    return { language, locale: localeFor(language), t: translatorFor(language), setLanguage };
  }, [language]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
