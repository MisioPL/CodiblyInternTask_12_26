import { useState, type FormEvent } from 'react';
import { ErrorBlock } from '../../components/ErrorBlock';
import { ApiError } from '../../api/client';
import { useCalendar, useChargers, useCreateReservation } from '../../api/reservations';
import type { Suggestion } from '../../api/types';
import { useForecastEnd } from '../../api/energy';
import { SuccessMessage } from '../../components/SuccessMessage';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { formatWindowRange } from '../../lib/format';
import { DAY_MS } from '../../lib/time';
import { dateInZone } from '../../lib/timeZone';
import { useTimeZone } from '../../lib/timeZoneContext';
import { useNow } from '../../lib/useNow';
import { ChargerPicker } from './ChargerPicker';
import { ForecastWarning } from './ForecastWarning';
import { alignedTicks, centeredRange, dayRange, hourTicks } from './gantt';
import { SlotFields } from './SlotFields';
import { SuggestionList } from './SuggestionList';
import {
  MAX_RESERVATION_AHEAD_DAYS,
  exceedsForecast,
  readSuggestions,
  resolveSlot,
  suggestionToFields,
  type Prefill,
} from './slot';
import { useChargerCity } from './useChargerCity';

// No charger is taken (what is shown right after a reservation was made).
const NONE: ReadonlySet<string> = new Set();

const DEFAULT_START_MINUTES = 10 * 60;
const DEFAULT_HOURS = 2;

const PROBLEM_KEYS = {
  INVALID_HOUR: 'reservation.invalidHour',
  IN_PAST: 'error.IN_PAST',
  TOO_FAR: 'error.TOO_FAR',
} as const;

export function ReservationForm({ prefill = null }: { prefill?: Prefill | null }) {
  const { timeZone } = useTimeZone();
  const { t } = useI18n();
  const now = useNow();

  const [chargerId, setChargerId] = useState(prefill?.chargerId ?? '');
  const [date, setDate] = useState(
    () => prefill?.date ?? dateInZone(new Date(now.getTime() + DAY_MS), timeZone),
  );
  const [minutes, setMinutes] = useState(prefill?.minutes ?? DEFAULT_START_MINUTES);
  const [hours, setHours] = useState(prefill?.hours ?? DEFAULT_HOURS);

  const chargers = useChargers();
  const create = useCreateReservation();
  const { cities, city, inCity, chosenCharger, changeCity, followCharger } = useChargerCity(
    chargers.data,
    chargerId,
    setChargerId,
  );

  const resolved = resolveSlot(date, minutes, hours, timeZone, now);
  const slot = 'slot' in resolved ? resolved.slot : null;
  const forecastEnd = useForecastEnd().data;

  // Each charger's own chart, with the new reservation drawn in the middle of it and the time
  // before and after. Without a valid slot it shows the chosen day. One query serves the charts and
  // the check for taken chargers: the slot is always inside the time around its middle.
  const day = slot
    ? centeredRange((slot.start.getTime() + slot.end.getTime()) / 2)
    : dayRange(date, timeZone);
  const dayCalendar = useCalendar(day);
  const draft = slot ? { start: slot.start.toISOString(), end: slot.end.toISOString() } : null;

  // Chargers that are taken for any part of the chosen slot are greyed out.
  const busy = new Set(
    slot
      ? dayCalendar.data
          ?.filter(
            (entry) =>
              Date.parse(entry.start) < slot.end.getTime() && Date.parse(entry.end) > slot.start.getTime(),
          )
          .map((entry) => entry.chargerId)
      : [],
  );
  const selectedIsBusy = busy.has(chargerId);

  // Beyond the forecast the user has to confirm; changing the slot withdraws the confirmation.
  const beyondForecast = slot !== null && exceedsForecast(slot.end, forecastEnd);
  const slotKey = slot ? `${slot.start.toISOString()}/${hours}` : null;
  const [confirmedSlot, setConfirmedSlot] = useState<string | null>(null);
  const confirmed = slotKey !== null && confirmedSlot === slotKey;

  const [asking, setAsking] = useState(false);
  const canSubmit =
    slot !== null &&
    chargerId !== '' &&
    !selectedIsBusy &&
    (!beyondForecast || confirmed) &&
    !create.isPending;

  // The form only asks; the reservation is made once the question is answered with yes.
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (slot && chargerId && !selectedIsBusy && (!beyondForecast || confirmed)) setAsking(true);
  };
  const reserve = () => {
    setAsking(false);
    if (!slot) return;
    create.mutate(
      { chargerId, start: slot.start.toISOString(), hours },
      {
        // The reservation is made: no charger stays chosen or marked, and the city stays where it is.
        onSuccess: () => {
          changeCity(city);
          setChargerId('');
        },
      },
    );
  };

  const pick = (suggestion: Suggestion) => {
    const fields = suggestionToFields(suggestion, timeZone);
    setChargerId(fields.chargerId);
    followCharger();
    setDate(fields.date);
    setMinutes(fields.minutes);
    create.reset();
  };

  // Any change of the fields starts a new reservation: the confirmation of the last one goes away.
  const edited =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      create.reset();
      set(value);
    };
  const error = create.error;
  const suggestions = error instanceof ApiError ? readSuggestions(error.details) : [];

  return (
    <form className="window-form" onSubmit={handleSubmit}>
      {chargers.isPending && <Skeleton label={t('reservation.loadingChargers')} height={56} />}
      {chargers.isError && <ErrorBlock error={chargers.error} onRetry={() => void chargers.refetch()} />}

      <SlotFields
        cities={cities}
        city={city}
        onCity={edited(changeCity)}
        date={date}
        minDate={dateInZone(now, timeZone)}
        maxDate={dateInZone(new Date(now.getTime() + MAX_RESERVATION_AHEAD_DAYS * DAY_MS), timeZone)}
        onDate={edited(setDate)}
        minutes={minutes}
        onMinutes={edited(setMinutes)}
        hours={hours}
        onHours={edited(setHours)}
        isTimeUnavailable={(value) => 'problem' in resolveSlot(date, value, hours, timeZone, now)}
      />
      <p className="hint">{t('reservation.zoneHint', { zone: timeZone })}</p>

      {'problem' in resolved && (
        <p role="alert" className="warning">
          {t(PROBLEM_KEYS[resolved.problem])}
        </p>
      )}

      <ChargerPicker
        chargers={inCity}
        chargerId={chargerId}
        onPick={edited(setChargerId)}
        busy={create.isSuccess ? NONE : busy}
        day={day}
        ticks={day ? (slot ? alignedTicks(day, timeZone) : hourTicks(day, timeZone)) : []}
        now={now}
        dayEntries={dayCalendar.data}
        draft={draft}
      />

      {beyondForecast && forecastEnd && (
        <ForecastWarning
          forecastEnd={forecastEnd}
          confirmed={confirmed}
          onConfirmedChange={(checked) => setConfirmedSlot(checked ? slotKey : null)}
        />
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
              // The location often starts with the city already.
              place: chosenCharger.location.startsWith(chosenCharger.city)
                ? chosenCharger.location
                : `${chosenCharger.city}, ${chosenCharger.location}`,
              range: formatWindowRange(slot.start.toISOString(), slot.end.toISOString(), timeZone),
              hours,
            })}
          </p>
        </ConfirmDialog>
      )}

      <button type="submit" disabled={!canSubmit}>
        {create.isPending ? t('reservation.submitting') : t('reservation.submit')}
      </button>
      {selectedIsBusy && (
        <p role="alert" className="warning">
          {t('reservation.selectedBusy')}
        </p>
      )}

      {create.isSuccess && (
        <SuccessMessage>
          {t('reservation.success', {
            code: create.data.charger.code,
            range: formatWindowRange(create.data.start, create.data.end, timeZone),
          })}
        </SuccessMessage>
      )}
      {error && (
        <ErrorBlock error={error}>
          <SuggestionList suggestions={suggestions} onPick={pick} />
        </ErrorBlock>
      )}
    </form>
  );
}
