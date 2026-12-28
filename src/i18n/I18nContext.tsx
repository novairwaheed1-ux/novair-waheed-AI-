import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { normalizeLanguage, TRANSLATIONS, type AppLanguage, type TranslationCatalog } from './translations';

interface I18nContextValue {
  language: AppLanguage;
  isRtl: boolean;
  dir: 'rtl' | 'ltr';
  t: TranslationCatalog;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'ar',
  isRtl: true,
  dir: 'rtl',
  t: TRANSLATIONS.ar,
});

export function I18nProvider({ language, children }: { language?: string | null; children: ReactNode }) {
  const normalized = normalizeLanguage(language);
  const isRtl = normalized === 'ar';
  const dir: 'rtl' | 'ltr' = isRtl ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = normalized;
    document.documentElement.dir = dir;
  }, [normalized, dir]);

  return (
    <I18nContext.Provider
      value={{
        language: normalized,
        isRtl,
        dir,
        t: TRANSLATIONS[normalized],
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
