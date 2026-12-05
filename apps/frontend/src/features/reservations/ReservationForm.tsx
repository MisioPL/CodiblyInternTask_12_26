import { useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { useCalendar, useChargers, useCreateReservation } from '../../api/reservations';
import type { Charger, Suggestion } from '../../api/types';
import { useForecastEnd } from '../../api/energy';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatDateTime, formatWindowRange } from '../../lib/format';
import { MAX_CHARGING_HOURS, MIN_CHARGING_HOURS } from '../../lib/sources';
import { dateInZone } from '../../lib/timeZone';
import { useTimeZone } from '../../lib/timeZoneContext';
import { SuggestionList } from './SuggestionList';
import {
  MAX_RESERVATION_AHEAD_DAYS,
  exceedsForecast,
  readSuggestions,
  resolveSlot,
  suggestionToFields,
  type Prefill,
} from './slot';

// A reservation starts on the full or the half hour: 48 choices, as minutes since midnight.
const START_TIMES = Array.from({ length: 48 }, (_, index) => index * 30);
const HOUR_OPTIONS = Array.from(
  { length: MAX_CHARGING_HOURS - MIN_CHARGING_HOURS + 1 },
  (_, index) => MIN_CHARGING_HOURS + index,
);
const DAY_MS = 24 * 60 * 60_000;

const PROBLEM_KEYS = {
  INVALID_HOUR: 'reservation.invalidHour',
  IN_PAST: 'error.IN_PAST',
  TOO_FAR: 'error.TOO_FAR',
} as const;

const formatTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// Chargers of one city together, in the order the server sends them.
function groupByCity(chargers: Charger[]): Map<string, Charger[]> {
  const groups = new Map<string, Charger[]>();
  for (const charger of chargers) groups.set(charger.city, [...(groups.get(charger.city) ?? []), charger]);
  return groups;
}

export function ReservationForm({ prefill = null }: { prefill?: Prefill | null }) {
  const { timeZone } = useTimeZone();
  const { t, locale } = useI18n();
  const now = new Date();

  const [chargerId, setChargerId] = useState(prefill?.chargerId ?? '');
  const [date, setDate] = useState(
    () => prefill?.date ?? dateInZone(new Date(now.getTime() + DAY_MS), timeZone),
  );
  const [minutes, setMinutes] = useState(prefill?.minutes ?? 10 * 60);
  const [hours, setHours] = useState(prefill?.hours ?? 2);

  const chargers = useChargers();
  const create = useCreateReservation();

  const resolved = resolveSlot(date, minutes, hours, timeZone, now);
  const slot = 'slot' in resolved ? resolved.slot : null;
  const forecastEnd = useForecastEnd().data;
  const calendar = useCalendar(slot ? { from: slot.start, to: slot.end } : null);

  // Chargers that are taken for any part of the chosen slot are greyed out.
  const busy = new Set(calendar.data?.map((entry) => entry.chargerId));
  const selectedIsBusy = busy.has(chargerId);

  // Beyond the forecast the user has to confirm; changing the slot withdraws the confirmation.
  const beyondForecast = slot !== null && exceedsForecast(slot.end, forecastEnd);
  const slotKey = slot ? `${slot.start.toISOString()}/${hours}` : null;
  const [confirmedSlot, setConfirmedSlot] = useState<string | null>(null);
  const confirmed = slotKey !== null && confirmedSlot === slotKey;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!slot || !chargerId || selectedIsBusy || (beyondForecast && !confirmed)) return;
    create.mutate({ chargerId, start: slot.start.toISOString(), hours });
  };

  const pick = (suggestion: Suggestion) => {
    const fields = suggestionToFields(suggestion, timeZone);
    setChargerId(fields.chargerId);
    setDate(fields.date);
    setMinutes(fields.minutes);
    create.reset();
  };

  const error = create.error;
  const suggestions = error instanceof ApiError ? readSuggestions(error.details) : [];
  const canSubmit =
    slot !== null &&
    chargerId !== '' &&
    !selectedIsBusy &&
    (!beyondForecast || confirmed) &&
    !create.isPending;

  return (
    <form className="window-form" onSubmit={handleSubmit}>
      {chargers.isPending && <Skeleton label={t('reservation.loadingChargers')} height={56} />}
      {chargers.isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(chargers.error, t)}</p>
          <button type="button" onClick={() => void chargers.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      )}

      <div className="reservation-fields">
        <div className="field">
          <label htmlFor="reservation-date">{t('reservation.date')}</label>
          <input
            id="reservation-date"
            type="date"
            value={date}
            min={dateInZone(now, timeZone)}
            max={dateInZone(new Date(now.getTime() + MAX_RESERVATION_AHEAD_DAYS * DAY_MS), timeZone)}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="reservation-time">{t('reservation.startTime')}</label>
          <select
            id="reservation-time"
            value={minutes}
            onChange={(event) => setMinutes(Number(event.target.value))}
          >
            {START_TIMES.map((value) => (
              <option key={value} value={value}>
                {formatTime(value)}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="reservation-hours">{t('reservation.duration')}</label>
          <select
            id="reservation-hours"
            value={hours}
            onChange={(event) => setHours(Number(event.target.value))}
          >
            {HOUR_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {t('common.hours', { n: value })}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="hint">{t('reservation.zoneHint', { zone: timeZone })}</p>

      {'problem' in resolved && (
        <p role="alert" className="warning">
          {t(PROBLEM_KEYS[resolved.problem])}
        </p>
      )}

      <fieldset className="field">
        <legend>{t('reservation.charger')}</legend>
        {[...groupByCity(chargers.data ?? [])].map(([city, inCity]) => (
          <div key={city} className="chargers" role="group" aria-label={city}>
            <h4 className="chargers__city">{city}</h4>
            {inCity.map((charger) => {
              const taken = busy.has(charger.id);
              return (
                <label key={charger.id} className={taken ? 'charger charger--busy' : 'charger'}>
                  <input
                    type="radio"
                    name="charger"
                    value={charger.id}
                    checked={chargerId === charger.id}
                    disabled={taken}
                    onChange={() => setChargerId(charger.id)}
                  />
                  <span>
                    <strong>{charger.code}</strong> {charger.name}, {charger.location}
                    {taken && t('reservation.busySuffix')}
                  </span>
                </label>
              );
            })}
          </div>
        ))}
        {selectedIsBusy && (
          <p role="alert" className="warning">
            {t('reservation.selectedBusy')}
          </p>
        )}
      </fieldset>

      {beyondForecast && forecastEnd && (
        <div className="forecast-warning" role="note">
          <p>
            {t('reservation.beyondForecast', {
              until: formatDateTime(forecastEnd.toISOString(), timeZone, locale),
            })}
          </p>
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmedSlot(event.target.checked ? slotKey : null)}
            />{' '}
            {t('reservation.confirmBeyond')}
          </label>
        </div>
      )}

      <button type="submit" disabled={!canSubmit}>
        {create.isPending ? t('reservation.submitting') : t('reservation.submit')}
      </button>

      {create.isSuccess && (
        <p role="status" className="success">
          {t('reservation.success', {
            code: create.data.charger.code,
            range: formatWindowRange(create.data.start, create.data.end, timeZone, locale),
          })}
        </p>
      )}
      {error && (
        <div className="error" role="alert">
          <p>{getErrorMessage(error, t)}</p>
          <SuggestionList suggestions={suggestions} onPick={pick} />
        </div>
      )}
    </form>
  );
}

