import { useState } from 'react';
import { usePlan } from '../../api/chargingPlan';
import { useChargers } from '../../api/reservations';
import type { BookingRequest, PlanVariant, WindowParams } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatDateTime } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';
import { PlanBookingDialog } from './PlanBookingDialog';
import { PlanBookingStatus } from './PlanBookingStatus';
import { PlanControls } from './PlanControls';
import { MAX_PARTS, readyByInstant } from './planInput';
import { PlanVariantCard } from './PlanVariantCard';
import { usePlanBooking } from './usePlanBooking';

interface PlanPanelProps {
  params: WindowParams;
  // A plan of one block is an ordinary reservation, so it goes through the booking form.
  onBook?: (booking: BookingRequest) => void;
}

export function PlanPanel({ params, onBook }: PlanPanelProps) {
  const { t } = useI18n();
  const { timeZone } = useTimeZone();
  const [readyByDate, setReadyByDate] = useState('');
  const [readyByTime, setReadyByTime] = useState('00:00');
  const [maxParts, setMaxParts] = useState(MAX_PARTS);

  const ready = readyByInstant(readyByDate, readyByTime, timeZone);
  const plan = usePlan('iso' in ready ? { ...params, readyBy: ready.iso, maxParts } : null);
  const chargers = useChargers();
  const { book, asking, cancelAsking, reserve, bookAsked } = usePlanBooking(onBook);
  const codeOf = (id: string) => chargers.data?.find((charger) => charger.id === id)?.code ?? '?';

  // A plan of several parts is booked here; a single part goes to the reservation form, if there is one.
  const buttonLabelFor = (variant: PlanVariant): string | null => {
    if (variant.parts.length > 1) return book.isPending ? t('reservation.submitting') : t('plan.book');
    if (!onBook) return null;
    return t('availability.book', { code: codeOf(variant.parts[0]?.chargerId ?? '') });
  };

  const baseline = plan.data?.variants[0]?.kind === 'CONTINUOUS' ? plan.data.variants[0].cleanShare : null;

  return (
    <div className="plan">
      <h3>{t('plan.title')}</h3>
      <p className="hint">{t('plan.intro')}</p>

      <PlanControls
        readyByDate={readyByDate}
        onReadyByDate={setReadyByDate}
        readyByTime={readyByTime}
        onReadyByTime={setReadyByTime}
        maxParts={maxParts}
        onMaxParts={setMaxParts}
      />

      {'invalid' in ready && (
        <p role="alert" className="warning">
          {t('reservation.invalidHour')}
        </p>
      )}
      {'iso' in ready && plan.isPending && <Skeleton label={t('plan.checking')} height={96} />}
      {plan.isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(plan.error, t)}</p>
          <button type="button" onClick={() => void plan.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      )}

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
                ? (variant.cleanShare - baseline).toFixed(1)
                : null
            }
            codeOf={codeOf}
            buttonLabel={buttonLabelFor(variant)}
            disabled={book.isPending}
            onReserve={() => reserve(variant)}
          />
        ))}
      </div>

      {asking && (
        <PlanBookingDialog variant={asking} codeOf={codeOf} onConfirm={bookAsked} onCancel={cancelAsking} />
      )}
      <PlanBookingStatus book={book} />
    </div>
  );
}
