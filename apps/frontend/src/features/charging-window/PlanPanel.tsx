import { useState } from 'react';
import { ApiError } from '../../api/client';
import { usePlan } from '../../api/chargingPlan';
import { useChargers, useCreateReservationPlan } from '../../api/reservations';
import type { BookingRequest, PlanVariant, WindowParams } from '../../api/types';
import { DateField } from '../../components/DateField';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatDateTime, formatPercent, formatWindowRange } from '../../lib/format';
import { zonedToUtc } from '../../lib/timeZone';
import { useTimeZone } from '../../lib/timeZoneContext';

const MAX_PARTS = 3;
const PART_CHOICES = Array.from({ length: MAX_PARTS }, (_, index) => index + 1);

interface PlanPanelProps {
  params: WindowParams;
  // A plan of one block is an ordinary reservation, so it goes through the booking form.
  onBook?: (booking: BookingRequest) => void;
}

// A date and a time as typed in the fields are a time on the wall clock of the chosen zone.
function readyByInstant(date: string, time: string, timeZone: string): { iso: string | null } | { invalid: true } {
  if (date === '') return { iso: null };
  const [hour, minute] = (time || '00:00').split(':').map(Number);
  const instant = zonedToUtc(date, hour ?? 0, timeZone, minute ?? 0);
  return instant ? { iso: instant.toISOString() } : { invalid: true };
}

// The parts that were taken, as the server reports them (positions in the request, from 0).
function takenParts(error: unknown): number[] {
  if (!(error instanceof ApiError) || error.code !== 'SLOT_TAKEN') return [];
  const parts = (error.details as { parts?: unknown } | undefined)?.parts;
  return Array.isArray(parts) ? parts.filter((part): part is number => typeof part === 'number') : [];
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
  const book = useCreateReservationPlan();
  const codeOf = (id: string) => chargers.data?.find((charger) => charger.id === id)?.code ?? '?';

  const reserve = (variant: PlanVariant) => {
    book.reset();
    const [first] = variant.parts;
    if (variant.parts.length === 1 && first) {
      onBook?.({ start: first.start, hours: first.hours, chargerId: first.chargerId });
      return;
    }
    book.mutate({
      parts: variant.parts.map(({ chargerId, start, hours }) => ({ chargerId, start, hours })),
    });
  };

  const baseline = plan.data?.variants[0]?.kind === 'CONTINUOUS' ? plan.data.variants[0].cleanShare : null;

  return (
    <div className="plan">
      <h3>{t('plan.title')}</h3>
      <p className="hint">{t('plan.intro')}</p>

      <div className="plan__controls">
        <div className="field">
          <label htmlFor="plan-ready-by">{t('plan.readyBy')}</label>
          <div className="plan__ready-by">
            <DateField id="plan-ready-by" value={readyByDate} onChange={setReadyByDate} />
            <input
              type="time"
              aria-label={t('plan.readyByTime')}
              value={readyByTime}
              onChange={(event) => setReadyByTime(event.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="plan-max-parts">{t('plan.maxParts')}</label>
          <select
            id="plan-max-parts"
            value={maxParts}
            onChange={(event) => setMaxParts(Number(event.target.value))}
          >
            {PART_CHOICES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="hint">{t('plan.readyByHint', { zone: timeZone })}</p>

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
          {t('plan.partialForecast', {
            until: formatDateTime(plan.data.searchRange.until, timeZone),
          })}
        </p>
      )}

      <div className="plan__variants">
        {plan.data?.variants.map((variant) => (
          <article key={variant.kind} className="plan-variant">
            <h4>{t(`plan.kind.${variant.kind}`)}</h4>
            <p className="plan-variant__value">
              {formatPercent(variant.cleanShare)}
              {baseline !== null && variant.kind !== 'CONTINUOUS' && (
                <small>
                  {' '}
                  {t('plan.cleanerBy', { diff: (variant.cleanShare - baseline).toFixed(1) })}
                </small>
              )}
            </p>
            <p className="hint">
              {t('plan.summary', { parts: variant.parts.length, city: variant.city })}
            </p>
            <ol className="plan-variant__parts">
              {variant.parts.map((part) => (
                <li key={part.start}>
                  {t('plan.part', {
                    range: formatWindowRange(part.start, part.end, timeZone),
                    hours: part.hours,
                    code: codeOf(part.chargerId),
                    share: formatPercent(part.cleanShare),
                  })}
                </li>
              ))}
            </ol>
            {(variant.parts.length > 1 || onBook) && (
              <button
                type="button"
                className="secondary"
                disabled={book.isPending}
                onClick={() => reserve(variant)}
              >
                {variant.parts.length > 1
                  ? book.isPending
                    ? t('reservation.submitting')
                    : t('plan.book')
                  : t('availability.book', { code: codeOf(variant.parts[0]?.chargerId ?? '') })}
              </button>
            )}
          </article>
        ))}
      </div>

      {book.isSuccess && (
        <p role="status" className="success">
          {t('plan.booked', { parts: book.data.reservations.length, hours: book.data.hours })}
        </p>
      )}
      {book.isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(book.error, t)}</p>
          {takenParts(book.error).length > 0 && (
            <p>
              {t('plan.partsTaken', {
                parts: takenParts(book.error)
                  .map((part) => part + 1)
                  .join(', '),
              })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
