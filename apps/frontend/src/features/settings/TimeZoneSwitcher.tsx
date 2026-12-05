import {
  TIME_ZONE_MODES,
  browserTimeZone,
  useTimeZone,
  type TimeZoneMode,
} from '../../lib/timeZoneContext';

const LABELS: Record<TimeZoneMode, () => string> = {
  london: () => 'Londyn (Europe/London)',
  browser: () => `Twoja strefa (${browserTimeZone()})`,
  utc: () => 'UTC',
};

export function TimeZoneSwitcher() {
  const { mode, setMode } = useTimeZone();

  return (
    <div className="time-zone-switcher">
      <label htmlFor="time-zone">Strefa czasowa</label>
      <select id="time-zone" value={mode} onChange={(event) => setMode(event.target.value as TimeZoneMode)}>
        {TIME_ZONE_MODES.map((value) => (
          <option key={value} value={value}>
            {LABELS[value]()}
          </option>
        ))}
      </select>
    </div>
  );
}
