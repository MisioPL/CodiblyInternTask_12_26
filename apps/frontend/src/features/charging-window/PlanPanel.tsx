import { useState } from 'react';
import { Collapsible } from '../../components/Collapsible';
import { ErrorBlock } from '../../components/ErrorBlock';
import { usePlan } from '../../api/chargingPlan';
import { useCalendar, useChargers } from '../../api/reservations';
import { groupByCity } from '../../lib/chargers';

import type { BookingRequest, PlanVariant, WindowParams } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { formatDateTime, formatDecimal } from '../../lib/format';
import { DAY_MS } from '../../lib/time';
import { dateInZone } from '../../lib/timeZone';
import { useChargerCode } from '../../lib/useChargerCode';
import { MAX_RESERVATION_AHEAD_DAYS } from '../reservations/slot';
import { useTimeZone } from '../../lib/timeZoneContext';
import { useNow } from '../../lib/useNow';
import { PlanBookingDialog } from './PlanBookingDialog';
import { PlanBookingStatus } from './PlanBookingStatus';
import { PlanControls, type PlanMode } from './PlanControls';
import { MAX_PARTS, readyByInstant, stayRange, type ReadyByProblem } from './planInput';
import { PlanVariantCard } from './PlanVariantCard';
import { spanOfPlans } from './planRanges';
import { usePlanBooking } from './usePlanBooking';

const READY_BY_PROBLEM_KEYS = {
  INVALID_HOUR: 'reservation.invalidHour',
  IN_PAST: 'error.IN_PAST',
  TOO_FAR: 'error.TOO_FAR',
} as const;

interface PlanPanelProps {
  // The charge to plan; null until a window has been searched for: only the controls show then.
  params: WindowParams | null;
  // A plan of one block is an ordinary reservation, so it goes through the booking form.
  onBook?: (booking: BookingRequest) => void;
}

export function PlanPanel({ params, onBook }: PlanPanelProps) {
  const { t, locale } = useI18n();
  const { timeZone } = useTimeZone();
  const [readyByDate, setReadyByDate] = useState('');
  const [readyByTime, setReadyByTime] = useState('00:00');
  const [maxParts, setMaxParts] = useState(MAX_PARTS);
  const [city, setCity] = useState('');
  const [mode, setMode] = useState<PlanMode>('deadline');
  const [stayHours, setStayHours] = useState(params?.hours ?? 1);

  const now = useNow();
  const chargers = useChargers();
  const cities = [...groupByCity(chargers.data ?? []).keys()];
  // The stay cannot be shorter than the charge itself.
  const stay = Math.max(stayHours, params?.hours ?? 1);
  const range = ((): { from: string | null; readyBy: string | null } | { problem: ReadyByProblem } => {
    if (mode === 'stay') return stayRange(readyByDate, readyByTime, stay, timeZone, now);
    const ready = readyByInstant(readyByDate, readyByTime, timeZone, now);
    return 'problem' in ready ? ready : { from: null, readyBy: ready.iso };
  })();
  const plan = usePlan(
    'problem' in range || !params ? null : { ...params, ...range, city: city || null, maxParts },
  );
  // One request for the reservations around every part of every plan.
  const calendar = useCalendar(spanOfPlans(plan.data?.variants ?? []));
  const { book, asking, cancelAsking, reserve, bookAsked } = usePlanBooking(onBook);
  const codeOf = useChargerCode();

  // A plan of several parts is booked here; a single part goes to the reservation form, if there is one.
  const buttonLabelFor = (variant: PlanVariant): string | null => {
    if (variant.parts.length > 1) return book.isPending ? t('reservation.submitting') : t('plan.book');
    if (!onBook) return null;
    return t('availability.book', { code: codeOf(variant.parts[0]?.chargerId ?? '') });
  };

  const baseline = plan.data?.variants[0]?.kind === 'CONTINUOUS' ? plan.data.variants[0].cleanShare : null;

  return (
    <div className="plan">
      <Collapsible level={3} title={t('plan.title')}>
        <p className="hint">{t('plan.intro')}</p>

        <PlanControls
          cities={cities}
          city={city}
          onCity={setCity}
          mode={mode}
          onMode={setMode}
          date={readyByDate}
          onDate={setReadyByDate}
          time={readyByTime}
          onTime={setReadyByTime}
          stayHours={stay}
          onStayHours={setStayHours}
          minStayHours={params?.hours ?? 1}
          maxParts={maxParts}
          onMaxParts={setMaxParts}
          minDate={dateInZone(now, timeZone)}
          maxDate={dateInZone(new Date(now.getTime() + MAX_RESERVATION_AHEAD_DAYS * DAY_MS), timeZone)}
        />

        {'problem' in range && (
          <p role="alert" className="warning">
            {t(READY_BY_PROBLEM_KEYS[range.problem])}
          </p>
        )}
        {params && !('problem' in range) && plan.isPending && (
          <Skeleton label={t('plan.checking')} height={96} />
        )}
        {plan.isError && <ErrorBlock error={plan.error} onRetry={() => void plan.refetch()} />}

        {plan.data && !plan.data.searchRange.complete && (
          <p className="warning" role="note">
            {t('plan.partialForecast', { until: formatDateTime(plan.data.searchRange.until, timeZone) })}
          </p>
        )}

        <div className="plan__variants">
          {plan.data?.variants.map((variant) => (
            <PlanVariantCard
              key={variant.kind}
              variant={variant}
              cleanerBy={
                baseline !== null && variant.kind !== 'CONTINUOUS'
                  ? formatDecimal(variant.cleanShare - baseline, locale)
                  : null
              }
              codeOf={codeOf}
              buttonLabel={buttonLabelFor(variant)}
              disabled={book.isPending}
              entries={calendar.data}
              onReserve={() => reserve(variant)}
            />
          ))}
        </div>

        {asking && (
          <PlanBookingDialog variant={asking} codeOf={codeOf} onConfirm={bookAsked} onCancel={cancelAsking} />
        )}
        <PlanBookingStatus book={book} />
      </Collapsible>
    </div>
  );
}
