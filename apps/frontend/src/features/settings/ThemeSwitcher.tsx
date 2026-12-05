import { useI18n } from '../../i18n/I18nContext';
import { THEME_MODES, useTheme, type ThemeMode } from '../../theme/ThemeContext';

export function ThemeSwitcher() {
  const { mode, setMode } = useTheme();
  const { t } = useI18n();

  return (
    <div className="setting">
      <label htmlFor="theme">{t('settings.theme')}</label>
      <select id="theme" value={mode} onChange={(event) => setMode(event.target.value as ThemeMode)}>
        {THEME_MODES.map((value) => (
          <option key={value} value={value}>
            {t(`settings.theme.${value}`)}
          </option>
        ))}
      </select>
    </div>
  );
}
