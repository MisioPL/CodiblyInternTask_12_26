import { useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { useCalendar, useChargers, useCreateReservation } from '../../api/reservations';
import type { Suggestion } from '../../api/types';
import { useForecastEnd } from '../../api/energy';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatDateTime, formatWindowRange } from '../../lib/format';
import { MAX_CHARGING_HOURS, MIN_CHARGING_HOURS } from '../../lib/sources';
import { DEFAULT_TIME_ZONE, dateInZone } from '../../lib/timeZone';
import { SuggestionList } from './SuggestionList';
import {
  MAX_RESERVATION_AHEAD_DAYS,
  exceedsForecast,
  readSuggestions,
  resolveSlot,
  suggestionToFields,
  type Prefill,
} from './slot';

const HOURS_OF_DAY = Array.from({ length: 24 }, (_, hour) => hour);
const HOUR_OPTIONS = Array.from(
  { length: MAX_CHARGING_HOURS - MIN_CHARGING_HOURS + 1 },
  (_, index) => MIN_CHARGING_HOURS + index,
);
const DAY_MS = 24 * 60 * 60_000;

const PROBLEM_MESSAGES = {
  INVALID_HOUR: 'Tej godziny nie ma w wybranym dniu (zmiana czasu). Wybierz inną.',
  IN_PAST: 'Rezerwacja musi zaczynać się w przyszłości.',
  TOO_FAR: `Rezerwacja może zaczynać się najwyżej ${MAX_RESERVATION_AHEAD_DAYS} dni od teraz.`,
} as const;

const pad = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

export function ReservationForm({ prefill = null }: { prefill?: Prefill | null }) {
  const timeZone = DEFAULT_TIME_ZONE;
  const now = new Date();

  const [chargerId, setChargerId] = useState('');
  const [date, setDate] = useState(
    () => prefill?.date ?? dateInZone(new Date(now.getTime() + DAY_MS), timeZone),
  );
  const [hour, setHour] = useState(prefill?.hour ?? 10);
  const [hours, setHours] = useState(prefill?.hours ?? 2);

  const chargers = useChargers();
  const create = useCreateReservation();

  const resolved = resolveSlot(date, hour, hours, timeZone, now);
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
    setHour(fields.hour);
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
      {chargers.isPending && <p role="status">Ładowanie ładowarek…</p>}
      {chargers.isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(chargers.error)}</p>
          <button type="button" onClick={() => void chargers.refetch()}>
            Spróbuj ponownie
          </button>
        </div>
      )}

      <div className="reservation-fields">
        <div className="field">
          <label htmlFor="reservation-date">Data</label>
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
          <label htmlFor="reservation-hour">Godzina rozpoczęcia</label>
          <select
            id="reservation-hour"
            value={hour}
            onChange={(event) => setHour(Number(event.target.value))}
          >
            {HOURS_OF_DAY.map((value) => (
              <option key={value} value={value}>
                {pad(value)}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="reservation-hours">Czas ładowania</label>
          <select
            id="reservation-hours"
            value={hours}
            onChange={(event) => setHours(Number(event.target.value))}
          >
            {HOUR_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {value} h
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="hint">Godziny w czasie {timeZone}.</p>
      {prefill?.rounded && (
        <p className="hint" role="note">
          Najlepsze okno zaczyna się o pół godziny, a rezerwacje zaczynają się o pełnych godzinach.
          Start przesunięto na następną pełną godzinę.
        </p>
      )}

      {'problem' in resolved && (
        <p role="alert" className="warning">
          {PROBLEM_MESSAGES[resolved.problem]}
        </p>
      )}

      <fieldset className="field">
        <legend>Ładowarka</legend>
        <div className="chargers">
          {chargers.data?.map((charger) => {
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
                  {taken && ' (zajęta w tym terminie)'}
                </span>
              </label>
            );
          })}
        </div>
        {selectedIsBusy && (
          <p role="alert" className="warning">
            Wybrana ładowarka jest zajęta w tym terminie. Wybierz inną lub zmień godzinę.
          </p>
        )}
      </fieldset>

      {beyondForecast && forecastEnd && (
        <div className="forecast-warning" role="note">
          <p>
            Dla tego terminu nie mamy prognozy miksu energetycznego (dane sięgają do{' '}
            {formatDateTime(forecastEnd.toISOString())}). Rezerwacja jest możliwa, ale nie wiemy, jak
            czysta będzie wtedy energia.
          </p>
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmedSlot(event.target.checked ? slotKey : null)}
            />{' '}
            Rozumiem i chcę zarezerwować mimo to
          </label>
        </div>
      )}

      <button type="submit" disabled={!canSubmit}>
        {create.isPending ? 'Rezerwuję…' : 'Zarezerwuj'}
      </button>

      {create.isSuccess && (
        <p role="status" className="success">
          Zarezerwowano {create.data.charger.code}: {formatWindowRange(create.data.start, create.data.end)}.
        </p>
      )}
      {error && (
        <div className="error" role="alert">
          <p>{getErrorMessage(error)}</p>
          <SuggestionList suggestions={suggestions} onPick={pick} />
        </div>
      )}
    </form>
  );
}

