import { formatUtcOffset } from '../../lib/timeZone';
import { useI18n } from '../../i18n/I18nContext';
import {
  TIME_ZONE_MODES,
  browserTimeZone,
  zoneForMode,
  useTimeZone,
  type TimeZoneMode,
} from '../../lib/timeZoneContext';

export function TimeZoneSwitcher() {
  const { mode, setMode } = useTimeZone();
  const { t } = useI18n();

  // The offset is the one in force now, so it follows summer time.
  const label = (value: TimeZoneMode) =>
    t(`settings.timeZone.${value}`, {
      zone: browserTimeZone(),
      offset: formatUtcOffset(zoneForMode(value)),
    });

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
