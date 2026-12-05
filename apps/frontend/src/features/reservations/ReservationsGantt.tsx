import { useState } from 'react';
import { useCalendar, useChargers } from '../../api/reservations';
import type { Charger } from '../../api/types';
import { DateField } from '../../components/DateField';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatDayLabel, formatWindowRange } from '../../lib/format';
import { dateInZone } from '../../lib/timeZone';
import { useTimeZone } from '../../lib/timeZoneContext';
import { useNow } from '../../lib/useNow';
import { progressOf } from './calendarEvents';
import { dayRange, hourTicks, nowMarker, placement, shiftDate } from './gantt';
import { clampDate, isPastDay, viewLimits } from './viewRange';

function groupByCity(chargers: Charger[]): Map<string, Charger[]> {
  const groups = new Map<string, Charger[]>();
  for (const charger of chargers) groups.set(charger.city, [...(groups.get(charger.city) ?? []), charger]);
  return groups;
}

// One day, one row per charger: when each of them is taken, and which of those are mine.
export function ReservationsGantt() {
  const { t, locale } = useI18n();
  const { timeZone } = useTimeZone();
  // The day is picked by its date; "today" follows the zone in use until a date is chosen.
  const [picked, setPicked] = useState<string | null>(null);
  const now = useNow();
  const limits = viewLimits(now, timeZone);
  // Kept inside the limits, also when the zone changes and moves what "today" is.
  const date = clampDate(picked ?? dateInZone(now, timeZone), limits);
  const range = dayRange(date, timeZone);

  const chargers = useChargers();
  const calendar = useCalendar(range);

  const ticks = range ? hourTicks(range, timeZone) : [];
  const nowAt = range ? nowMarker(now, range) : null;
  // A failing charger list is already reported by the reservation form above.
  const failure = calendar.error;

  return (
    <div className="gantt">
      <h3>{t('gantt.title')}</h3>
      <p className="hint">{t('gantt.hint', { zone: timeZone })}</p>

      <div className="gantt__controls">
        <button
          type="button"
          className="secondary"
          disabled={date <= limits.min}
          onClick={() => setPicked(shiftDate(date, -1))}
        >
          {t('gantt.prevDay')}
        </button>
        <div className="field">
          <label htmlFor="gantt-date">{t('gantt.date')}</label>
          <DateField
            id="gantt-date"
            value={date}
            min={limits.min}
            max={limits.max}
            onChange={(next) => next >= limits.min && next <= limits.max && setPicked(next)}
          />
        </div>
        <button
          type="button"
          className="secondary"
          disabled={date >= limits.max}
          onClick={() => setPicked(shiftDate(date, 1))}
        >
          {t('gantt.nextDay')}
        </button>
        <button type="button" className="secondary" onClick={() => setPicked(null)}>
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
        <div className="error" role="alert">
          <p>{getErrorMessage(failure, t)}</p>
          <button
            type="button"
            onClick={() => {
              void chargers.refetch();
              void calendar.refetch();
            }}
          >
            {t('common.retry')}
          </button>
        </div>
      )}
      {failure == null && !chargers.isError && (chargers.isPending || calendar.isPending) && (
        <Skeleton label={t('gantt.loading')} height={160} />
      )}

      {range && chargers.data && calendar.data && (
        <div className="gantt__chart">
          <div className="gantt__row gantt__row--axis" aria-hidden="true">
            <span className="gantt__label" />
            <div className="gantt__track">
              {ticks.map((tick) => (
                <span key={tick.left} className="gantt__tick" style={{ left: `${tick.left}%` }}>
                  {tick.label}
                </span>
              ))}
            </div>
          </div>
          {[...groupByCity(chargers.data)].map(([city, inCity]) => (
            <div key={city} className="gantt__city">
              <div className="gantt__city-name">{city}</div>
              {inCity.map((charger) => (
                <div key={charger.id} className="gantt__row">
                  <span className="gantt__label">{charger.code}</span>
                  <div className="gantt__track">
                    {ticks.map((tick) => (
                      <span key={tick.left} className="gantt__grid" style={{ left: `${tick.left}%` }} />
                    ))}
                    {nowAt !== null && <span className="gantt__now" style={{ left: `${nowAt}%` }} />}
                    {calendar.data
                      .filter((entry) => entry.chargerId === charger.id)
                      .map((entry) => {
                        const place = placement(entry.start, entry.end, range);
                        if (!place) return null;
                        const description = t(entry.mine ? 'gantt.barMine' : 'gantt.barBusy', {
                          code: charger.code,
                          range: formatWindowRange(entry.start, entry.end, timeZone),
                        });
                        return (
                          <div
                            key={`${entry.start}-${entry.end}`}
                            role="img"
                            aria-label={description}
                            title={description}
                            className={`gantt__bar${entry.mine ? ' gantt__bar--mine' : ''} gantt__bar--${progressOf(entry.start, entry.end, now)}`}
                            style={{ left: `${place.left}%`, width: `${place.width}%` }}
                          />
                        );
                      })}
                  </div>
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
    </div>
  );
}
