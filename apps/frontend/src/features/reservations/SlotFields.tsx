import { DateField } from '../../components/DateField';
import { useI18n } from '../../i18n/I18nContext';
import { MAX_CHARGING_HOURS, MIN_CHARGING_HOURS } from '../../lib/sources';
import { START_STEP_MINUTES } from './slot';

// The times a reservation may start at, as minutes since midnight.
const MINUTES_PER_DAY = 24 * 60;
const START_TIMES = Array.from(
  { length: MINUTES_PER_DAY / START_STEP_MINUTES },
  (_, index) => index * START_STEP_MINUTES,
);
const HOUR_OPTIONS = Array.from(
  { length: MAX_CHARGING_HOURS - MIN_CHARGING_HOURS + 1 },
  (_, index) => MIN_CHARGING_HOURS + index,
);

const formatTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

interface SlotFieldsProps {
  cities: string[];
  city: string;
  onCity: (city: string) => void;
  date: string;
  minDate: string;
  maxDate: string;
  onDate: (date: string) => void;
  minutes: number;
  onMinutes: (minutes: number) => void;
  hours: number;
  onHours: (hours: number) => void;
  // Start times that cannot be chosen on the picked day (already past, or too far ahead).
  isTimeUnavailable: (minutes: number) => boolean;
}

// City, day, start and length of a reservation.
export function SlotFields(props: SlotFieldsProps) {
  const { t } = useI18n();

  return (
    <div className="reservation-fields">
      <div className="field">
        <label htmlFor="reservation-city">{t('reservation.city')}</label>
        <select
          id="reservation-city"
          value={props.city}
          onChange={(event) => props.onCity(event.target.value)}
        >
          {props.cities.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="reservation-date">{t('reservation.date')}</label>
        <DateField
          id="reservation-date"
          value={props.date}
          min={props.minDate}
          max={props.maxDate}
          onChange={props.onDate}
          required
        />
      </div>

      <div className="field">
        <label htmlFor="reservation-time">{t('reservation.startTime')}</label>
        <select
          id="reservation-time"
          value={props.minutes}
          onChange={(event) => props.onMinutes(Number(event.target.value))}
        >
          {START_TIMES.map((value) => (
            <option key={value} value={value} disabled={props.isTimeUnavailable(value)}>
              {formatTime(value)}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="reservation-hours">{t('reservation.duration')}</label>
        <select
          id="reservation-hours"
          value={props.hours}
          onChange={(event) => props.onHours(Number(event.target.value))}
        >
          {HOUR_OPTIONS.map((value) => (
            <option key={value} value={value}>
              {t('common.hours', { n: value })}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
