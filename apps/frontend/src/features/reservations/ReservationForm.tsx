import { useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { useCalendar, useChargers, useCreateReservation } from '../../api/reservations';
import type { Charger, Suggestion } from '../../api/types';
import { useForecastEnd } from '../../api/energy';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DateField } from '../../components/DateField';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatDateTime, formatWindowRange } from '../../lib/format';
import { MAX_CHARGING_HOURS, MIN_CHARGING_HOURS } from '../../lib/sources';
import { dateInZone } from '../../lib/timeZone';
import { useTimeZone } from '../../lib/timeZoneContext';
import { DayAxis, DayTrack } from './DayTrack';
import { dayRange, hourTicks } from './gantt';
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
  const { t } = useI18n();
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

  // The chosen day on each charger's own chart, with the new reservation drawn on it.
  const day = dayRange(date, timeZone);
  const dayCalendar = useCalendar(day);
  const ticks = day ? hourTicks(day, timeZone) : [];
  const draft = slot ? { start: slot.start.toISOString(), end: slot.end.toISOString() } : null;

  const byCity = groupByCity(chargers.data ?? []);
  const cities = [...byCity.keys()];
  const [pickedCity, setPickedCity] = useState<string | null>(null);
  const chosenCharger = chargers.data?.find((charger) => charger.id === chargerId);
  // The city of the chosen charger (a suggestion may pick one elsewhere), else the first one.
  const city = pickedCity ?? chosenCharger?.city ?? cities[0] ?? '';
  const inCity = byCity.get(city) ?? [];

  const changeCity = (next: string) => {
    setPickedCity(next);
    if (chosenCharger && chosenCharger.city !== next) setChargerId('');
  };

  // Chargers that are taken for any part of the chosen slot are greyed out.
  const busy = new Set(calendar.data?.map((entry) => entry.chargerId));
  const selectedIsBusy = busy.has(chargerId);

  // Beyond the forecast the user has to confirm; changing the slot withdraws the confirmation.
  const beyondForecast = slot !== null && exceedsForecast(slot.end, forecastEnd);
  const slotKey = slot ? `${slot.start.toISOString()}/${hours}` : null;
  const [confirmedSlot, setConfirmedSlot] = useState<string | null>(null);
  const confirmed = slotKey !== null && confirmedSlot === slotKey;

  const [asking, setAsking] = useState(false);
  // The form only asks; the reservation is made once the question is answered with yes.
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!slot || !chargerId || selectedIsBusy || (beyondForecast && !confirmed)) return;
    setAsking(true);
  };
  const reserve = () => {
    setAsking(false);
    if (slot) create.mutate({ chargerId, start: slot.start.toISOString(), hours });
  };

  const pick = (suggestion: Suggestion) => {
    const fields = suggestionToFields(suggestion, timeZone);
    setChargerId(fields.chargerId);
    setPickedCity(null);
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
          <label htmlFor="reservation-city">{t('reservation.city')}</label>
          <select id="reservation-city" value={city} onChange={(event) => changeCity(event.target.value)}>
            {cities.map((name) => (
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
            value={date}
            min={dateInZone(now, timeZone)}
            max={dateInZone(new Date(now.getTime() + MAX_RESERVATION_AHEAD_DAYS * DAY_MS), timeZone)}
            onChange={setDate}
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
        <p className="hint">{t('reservation.chartsHint', { zone: timeZone })}</p>
        <div className="chargers">
          {day && <DayAxis ticks={ticks} range={day} now={now} />}
          {inCity.map((charger) => {
            const taken = busy.has(charger.id);
            const chosen = chargerId === charger.id;
            return (
              <div key={charger.id} className="charger-block">
                <label className={taken ? 'charger charger--busy' : 'charger'}>
                  <input
                    type="radio"
                    name="charger"
                    value={charger.id}
                    checked={chosen}
                    onChange={() => setChargerId(charger.id)}
                  />
                  <span>
                    <strong>{charger.code}</strong> {charger.name}, {charger.location}
                    {taken && t('reservation.busySuffix')}
                  </span>
                </label>
                {day && dayCalendar.data && (
                  <div className="gantt__row">
                    <DayTrack
                      code={charger.code}
                      range={day}
                      ticks={ticks}
                      now={now}
                      entries={dayCalendar.data.filter((entry) => entry.chargerId === charger.id)}
                      draft={chosen ? draft : null}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className="gantt__legend">
          <span className="gantt__swatch gantt__swatch--draft" /> {t('gantt.legendDraft')}{' '}
          <span className="gantt__swatch gantt__swatch--clash" /> {t('gantt.legendClash')}{' '}
          <span className="gantt__swatch gantt__swatch--mine" /> {t('gantt.legendMine')}{' '}
          <span className="gantt__swatch" /> {t('gantt.legendBusy')}
        </p>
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
              until: formatDateTime(forecastEnd.toISOString(), timeZone),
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

      {asking && slot && chosenCharger && (
        <ConfirmDialog
          title={t('confirm.reserveTitle')}
          confirmLabel={t('confirm.reserveYes')}
          onConfirm={reserve}
          onCancel={() => setAsking(false)}
        >
          <p>
            {t('confirm.reserveText', {
              code: chosenCharger.code,
              place: `${chosenCharger.city}, ${chosenCharger.location}`,
              range: formatWindowRange(slot.start.toISOString(), slot.end.toISOString(), timeZone),
              hours,
            })}
          </p>
        </ConfirmDialog>
      )}

      <button type="submit" disabled={!canSubmit}>
        {create.isPending ? t('reservation.submitting') : t('reservation.submit')}
      </button>

      {create.isSuccess && (
        <p role="status" className="success">
          {t('reservation.success', {
            code: create.data.charger.code,
            range: formatWindowRange(create.data.start, create.data.end, timeZone),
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

