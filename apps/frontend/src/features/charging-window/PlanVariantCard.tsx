import { useCalendar, useChargers } from '../../api/reservations';
import type { PlanVariant } from '../../api/types';
import { useI18n } from '../../i18n/I18nContext';
import { formatPercent, formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';
import { useNow } from '../../lib/useNow';
import { clashes, centeredRange } from '../reservations/gantt';
import { PlanPartChart } from './PlanPartChart';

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
  const { t, locale } = useI18n();
  const { timeZone } = useTimeZone();
  const now = useNow();

  // Each part is shown centred, with the time before and after it. One request covers all of them.
  const ranges = variant.parts.map((part) =>
    centeredRange((Date.parse(part.start) + Date.parse(part.end)) / 2),
  );
  const span =
    ranges.length > 0
      ? {
          from: new Date(Math.min(...ranges.map((range) => range.from.getTime()))),
          to: new Date(Math.max(...ranges.map((range) => range.to.getTime()))),
        }
      : null;
  const calendar = useCalendar(span);
  const chargers = useChargers();
  const inCity = chargers.data?.filter((charger) => charger.city === variant.city) ?? [];

  const entriesOf = (chargerId: string) =>
    calendar.data?.filter((entry) => entry.chargerId === chargerId) ?? [];
  const overlaps = variant.parts.some((part) => clashes(part, entriesOf(part.chargerId)).length > 0);

  return (
    <article className="plan-variant">
      <h4>{t(`plan.kind.${variant.kind}`)}</h4>
      <p className="plan-variant__value">
        {formatPercent(variant.cleanShare, locale)}
        {cleanerBy !== null && <small> {t('plan.cleanerBy', { diff: cleanerBy })}</small>}
      </p>
      <p className="hint">{t('plan.summary', { parts: variant.parts.length, city: variant.city })}</p>
      <ol className="plan-variant__parts">
        {variant.parts.map((part, index) => {
          const range = ranges[index];
          return (
            <li key={part.start}>
              {t('plan.part', {
                range: formatWindowRange(part.start, part.end, timeZone),
                hours: part.hours,
                code: codeOf(part.chargerId),
                share: formatPercent(part.cleanShare),
              })}
              {range && calendar.data && chargers.data && (
                <PlanPartChart
                  chargers={inCity}
                  part={part}
                  range={range}
                  now={now}
                  entries={calendar.data}
                />
              )}
            </li>
          );
        })}
      </ol>
      <p className="gantt__legend">
        <span className="gantt__swatch gantt__swatch--draft" /> {t('gantt.legendDraft')}{' '}
        <span className="gantt__swatch gantt__swatch--clash" /> {t('gantt.legendClash')}{' '}
        <span className="gantt__swatch gantt__swatch--mine" /> {t('gantt.legendMine')}{' '}
        <span className="gantt__swatch" /> {t('gantt.legendBusy')}
      </p>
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
