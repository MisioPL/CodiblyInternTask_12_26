import { useCalendar } from '../../api/reservations';
import type { PlanVariant } from '../../api/types';
import { useI18n } from '../../i18n/I18nContext';
import { formatPercent, formatWindowRange } from '../../lib/format';
import { dateInZone } from '../../lib/timeZone';
import { useTimeZone } from '../../lib/timeZoneContext';
import { useNow } from '../../lib/useNow';
import { DayAxis, DayTrack } from '../reservations/DayTrack';
import { clashes, dayRange, hourTicks } from '../reservations/gantt';

interface PlanVariantCardProps {
  variant: PlanVariant;
  // Percentage points the plan is cleaner than the plain one, when it is worth saying.
  cleanerBy: string | null;
  codeOf: (chargerId: string) => string;
  // A plan of one part is booked through the form, one of several in one go.
  buttonLabel: string | null;
  disabled: boolean;
  onReserve: () => void;
}

// One way of charging: its parts, each drawn on its own charger and day, and the button to book it.
// A part that overlaps a reservation made in the meantime is red, and the plan cannot be booked.
export function PlanVariantCard({
  variant,
  cleanerBy,
  codeOf,
  buttonLabel,
  disabled,
  onReserve,
}: PlanVariantCardProps) {
  const { t } = useI18n();
  const { timeZone } = useTimeZone();
  const now = useNow();

  // One request for everything the parts touch: from the first day to the end of the last one.
  const days = variant.parts.map((part) => dayRange(dateInZone(part.start, timeZone), timeZone));
  const starts = days.flatMap((day) => (day ? [day.from.getTime()] : []));
  const ends = [
    ...days.flatMap((day) => (day ? [day.to.getTime()] : [])),
    ...variant.parts.map((part) => Date.parse(part.end)),
  ];
  const span =
    starts.length > 0 ? { from: new Date(Math.min(...starts)), to: new Date(Math.max(...ends)) } : null;
  const calendar = useCalendar(span);

  const entriesOf = (chargerId: string) =>
    calendar.data?.filter((entry) => entry.chargerId === chargerId) ?? [];
  const overlaps = variant.parts.some((part) => clashes(part, entriesOf(part.chargerId)).length > 0);

  return (
    <article className="plan-variant">
      <h4>{t(`plan.kind.${variant.kind}`)}</h4>
      <p className="plan-variant__value">
        {formatPercent(variant.cleanShare)}
        {cleanerBy !== null && (
          <small> {t('plan.cleanerBy', { diff: cleanerBy })}</small>
        )}
      </p>
      <p className="hint">{t('plan.summary', { parts: variant.parts.length, city: variant.city })}</p>
      <ol className="plan-variant__parts">
        {variant.parts.map((part, index) => {
          const day = days[index];
          const ticks = day ? hourTicks(day, timeZone) : [];
          return (
            <li key={part.start}>
              {t('plan.part', {
                range: formatWindowRange(part.start, part.end, timeZone),
                hours: part.hours,
                code: codeOf(part.chargerId),
                share: formatPercent(part.cleanShare),
              })}
              {day && calendar.data && (
                <div className="plan-variant__chart chargers">
                  <DayAxis ticks={ticks} range={day} now={now} />
                  <div className="gantt__row">
                    <DayTrack
                      code={codeOf(part.chargerId)}
                      range={day}
                      ticks={ticks}
                      now={now}
                      entries={entriesOf(part.chargerId)}
                      draft={part}
                    />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {overlaps && (
        <p className="warning" role="alert">
          {t('plan.clash')}
        </p>
      )}
      {buttonLabel !== null && (
        <button type="button" className="secondary" disabled={disabled || overlaps} onClick={onReserve}>
          {buttonLabel}
        </button>
      )}
    </article>
  );
}
