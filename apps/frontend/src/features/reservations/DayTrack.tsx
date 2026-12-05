import type { CalendarEntry } from '../../api/types';
import { useI18n } from '../../i18n/I18nContext';
import { formatTime, formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';
import { progressOf } from './calendarEvents';
import { clashes, nowMarker, placement, type DayRange, type Span, type Tick } from './gantt';

interface DayTrackProps {
  code: string;
  range: DayRange;
  ticks: Tick[];
  now: Date;
  // Reservations of this one charger.
  entries: readonly CalendarEntry[];
  // A reservation that is only being planned: drawn on top, red where it overlaps a taken time.
  draft?: Span | null;
}

// One charger on one day: the grid, the time now, its reservations and, if any, a draft.
export function DayTrack({ code, range, ticks, now, entries, draft = null }: DayTrackProps) {
  const { t } = useI18n();
  const { timeZone } = useTimeZone();
  const nowAt = nowMarker(now, range);
  const draftPlace = draft ? placement(draft.start, draft.end, range) : null;

  return (
    <div className="gantt__track">
      {ticks.map((tick) => (
        <span key={tick.left} className="gantt__grid" style={{ left: `${tick.left}%` }} />
      ))}
      {nowAt !== null && <span className="gantt__now" style={{ left: `${nowAt}%` }} />}
      {entries.map((entry) => {
        const place = placement(entry.start, entry.end, range);
        if (!place) return null;
        const description = t(entry.mine ? 'gantt.barMine' : 'gantt.barBusy', {
          code,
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
      {draft && draftPlace && (
        <div
          role="img"
          aria-label={t('gantt.draft', { code, range: formatWindowRange(draft.start, draft.end, timeZone) })}
          className="gantt__draft"
          style={{ left: `${draftPlace.left}%`, width: `${draftPlace.width}%` }}
        />
      )}
      {draft &&
        clashes(draft, entries).map((clash) => {
          const place = placement(clash.start, clash.end, range);
          if (!place) return null;
          const description = t('gantt.clash', {
            code,
            range: formatWindowRange(clash.start, clash.end, timeZone),
          });
          return (
            <div
              key={`${clash.start}-${clash.end}`}
              role="img"
              aria-label={description}
              title={description}
              className="gantt__clash"
              style={{ left: `${place.left}%`, width: `${place.width}%` }}
            />
          );
        })}
    </div>
  );
}

// The hour labels above or below tracks that use the same ticks.
export function DayAxis({ ticks, range, now }: { ticks: Tick[]; range?: DayRange; now?: Date }) {
  const { timeZone } = useTimeZone();
  const nowAt = range && now ? nowMarker(now, range) : null;
  return (
    <div className="gantt__row gantt__row--axis" aria-hidden="true">
      <span className="gantt__label" />
      <div className="gantt__track">
        {ticks.map((tick) => (
          <span
            key={tick.left}
            // An hour label that would sit under the label of the time now is left out.
            className={`gantt__tick${nowAt !== null && Math.abs(tick.left - nowAt) < 8 ? ' gantt__tick--hidden' : ''}`}
            style={{ left: `${tick.left}%` }}
          >
            {tick.label}
          </span>
        ))}
        {nowAt !== null && now && (
          <>
            <span className="gantt__now-label" style={{ left: `${nowAt}%` }}>
              {formatTime(now.getTime(), timeZone)}
            </span>
            <span className="gantt__now gantt__now--axis" style={{ left: `${nowAt}%` }} />
          </>
        )}
      </div>
    </div>
  );
}
