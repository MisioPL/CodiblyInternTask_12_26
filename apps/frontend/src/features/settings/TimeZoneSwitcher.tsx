import { useI18n } from '../../i18n/I18nContext';
import {
  TIME_ZONE_MODES,
  browserTimeZone,
  useTimeZone,
  type TimeZoneMode,
} from '../../lib/timeZoneContext';

export function TimeZoneSwitcher() {
  const { mode, setMode } = useTimeZone();
  const { t } = useI18n();

  const label = (value: TimeZoneMode) =>
    value === 'browser'
      ? t('settings.timeZone.browser', { zone: browserTimeZone() })
      : t(`settings.timeZone.${value}`);

  return (
    <div className="setting">
      <label htmlFor="time-zone">{t('settings.timeZone')}</label>
      <select id="time-zone" value={mode} onChange={(event) => setMode(event.target.value as TimeZoneMode)}>
        {TIME_ZONE_MODES.map((value) => (
          <option key={value} value={value}>
            {label(value)}
          </option>
        ))}
      </select>
    </div>
  );
}
