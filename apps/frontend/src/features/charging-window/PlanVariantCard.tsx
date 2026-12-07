import { useChargers } from '../../api/reservations';
import { Collapsible } from '../../components/Collapsible';
import type { CalendarEntry, PlanVariant } from '../../api/types';
import { useI18n } from '../../i18n/I18nContext';
import { formatPercent, formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';
import { useNow } from '../../lib/useNow';
import { clashes } from '../reservations/gantt';
import { partRanges } from './planRanges';
import { PlanPartChart } from './PlanPartChart';

interface PlanVariantCardProps {
  variant: PlanVariant;
  // Percentage points the plan is cleaner than the plain one, when it is worth saying.
  cleanerBy: string | null;
  codeOf: (chargerId: string) => string;
  // A plan of one part is booked through the form, one of several in one go.
  buttonLabel: string | null;
  disabled: boolean;
  // Everyone's reservations around the parts, loaded once for all the plans; undefined while loading.
  entries: readonly CalendarEntry[] | undefined;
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
  entries,
  onReserve,
}: PlanVariantCardProps) {
  const { t, locale } = useI18n();
  const { timeZone } = useTimeZone();
  const now = useNow();

  const ranges = partRanges(variant);
  const chargers = useChargers();
  const inCity = chargers.data?.filter((charger) => charger.city === variant.city) ?? [];

  const entriesOf = (chargerId: string) => entries?.filter((entry) => entry.chargerId === chargerId) ?? [];
  const overlaps = variant.parts.some((part) => clashes(part, entriesOf(part.chargerId)).length > 0);

  return (
    <article className="plan-variant">
      <Collapsible
        level={4}
        title={t(`plan.kind.${variant.kind}`)}
        summary={formatPercent(variant.cleanShare, locale)}
      >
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
                  share: formatPercent(part.cleanShare, locale),
                })}
                {range && entries && chargers.data && (
                  <PlanPartChart
                    chargers={inCity.filter((charger) => charger.id === part.chargerId)}
                    part={part}
                    range={range}
                    now={now}
                    entries={entries}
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
      </Collapsible>
    </article>
  );
}
