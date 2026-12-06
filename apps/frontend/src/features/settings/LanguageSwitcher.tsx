import { useI18n } from '../../i18n/I18nContext';
import { LANGUAGES, type Language } from '../../i18n/translate';

const NAMES: Record<Language, string> = { pl: 'Polski', en: 'English' };

export function LanguageSwitcher() {
  const { language, setLanguage, t } = useI18n();

  return (
    <div className="setting">
      <label htmlFor="language">{t('settings.language')}</label>
      <select
        id="language"
        value={language}
        onChange={(event) => setLanguage(event.target.value as Language)}
      >
        {LANGUAGES.map((value) => (
          <option key={value} value={value}>
            {NAMES[value]}
          </option>
        ))}
      </select>
    </div>
  );
}
