import { useState } from 'react';
import { Collapsible } from '../../components/Collapsible';
import { useCalendar, useChargers } from '../../api/reservations';
import { ErrorBlock } from '../../components/ErrorBlock';
import { DateField } from '../../components/DateField';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { groupByCity } from '../../lib/chargers';
import { formatDayLabel } from '../../lib/format';
import { dateInZone } from '../../lib/timeZone';
import { useTimeZone } from '../../lib/timeZoneContext';
import { DAY_MS } from '../../lib/time';
import { useNow } from '../../lib/useNow';
import { DayAxis, DayTrack } from './DayTrack';
import { alignedTicks, centeredRange, dayRange, hourTicks, shiftDate } from './gantt';
import type { DayJump } from './slot';
import { clampDate, isPastDay, viewLimits } from './viewRange';

// One day, one row per charger: when each of them is taken, and which of those are mine.
export function ReservationsGantt({ jump = null }: { jump?: DayJump | null }) {
  const { t, locale } = useI18n();
  const { timeZone } = useTimeZone();
  // The day is picked by its date; "today" follows the zone in use until a date is chosen.
  const [picked, setPicked] = useState<string | null>(null);
  // Booking a found window centres the chart on that window, with the time before and after it
  // (adjusted while rendering, not in an effect). Picking a day goes back to whole days.
  const [focus, setFocus] = useState<Date | null>(null);
  const [jumpedTo, setJumpedTo] = useState(0);
  if (jump && jump.id !== jumpedTo) {
    setJumpedTo(jump.id);
    setPicked(null);
    setFocus(new Date(jump.center));
  }
  const now = useNow();
  const limits = viewLimits(now, timeZone);
  // Kept inside the limits, also when the zone changes and moves what "today" is.
  const date = clampDate(focus ? dateInZone(focus, timeZone) : (picked ?? dateInZone(now, timeZone)), limits);
  const range = focus ? centeredRange(focus) : dayRange(date, timeZone);
  const pickDay = (next: string | null) => {
    setFocus(null);
    setPicked(next);
  };
  const move = (days: number) =>
    focus ? setFocus(new Date(focus.getTime() + days * DAY_MS)) : pickDay(shiftDate(date, days));

  const chargers = useChargers();
  const calendar = useCalendar(range);

  const ticks = range ? (focus ? alignedTicks(range, timeZone) : hourTicks(range, timeZone)) : [];
  // A failing charger list is already reported by the reservation form above.
  const failure = calendar.error;

  return (
    <div className="gantt">
      <Collapsible level={3} title={t('gantt.title')}>
        <p className="hint">{t('gantt.hint', { zone: timeZone })}</p>

        <div className="gantt__controls">
          <button type="button" className="secondary" disabled={date <= limits.min} onClick={() => move(-1)}>
            {t('gantt.prevDay')}
          </button>
          <div className="field">
            <label htmlFor="gantt-date">{t('gantt.date')}</label>
            <DateField
              id="gantt-date"
              value={date}
              min={limits.min}
              max={limits.max}
              onChange={(next) => next >= limits.min && next <= limits.max && pickDay(next)}
            />
          </div>
          <button type="button" className="secondary" disabled={date >= limits.max} onClick={() => move(1)}>
            {t('gantt.nextDay')}
          </button>
          <button type="button" className="secondary" onClick={() => pickDay(null)}>
            {t('calendar.today')}
          </button>
        </div>
        <p className="gantt__day">{formatDayLabel(date, locale)}</p>
        {isPastDay(date, now, timeZone) && (
          <p className="warning" role="note">
            {t('gantt.past')}
          </p>
        )}

        {failure != null && (
          <ErrorBlock
            error={failure}
            onRetry={() => {
              void chargers.refetch();
              void calendar.refetch();
            }}
          />
        )}
        {failure == null && !chargers.isError && (chargers.isPending || calendar.isPending) && (
          <Skeleton label={t('gantt.loading')} height={160} />
        )}

        {range && chargers.data && calendar.data && (
          <div className="gantt__chart">
            <DayAxis ticks={ticks} range={range} now={now} />
            {[...groupByCity(chargers.data)].map(([city, inCity]) => (
              <div key={city} className="gantt__city">
                <div className="gantt__city-name">{city}</div>
                {inCity.map((charger) => (
                  <div key={charger.id} className="gantt__row">
                    <span className="gantt__label">{charger.code}</span>
                    <DayTrack
                      code={charger.code}
                      range={range}
                      ticks={ticks}
                      now={now}
                      entries={calendar.data.filter((entry) => entry.chargerId === charger.id)}
                    />
                  </div>
                ))}
              </div>
            ))}
            <p className="gantt__legend">
              <span className="gantt__swatch gantt__swatch--mine" /> {t('gantt.legendMine')}{' '}
              <span className="gantt__swatch" /> {t('gantt.legendBusy')}
            </p>
          </div>
        )}
      </Collapsible>
    </div>
  );
}
