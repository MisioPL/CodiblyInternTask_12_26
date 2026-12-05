import { useState } from 'react';
import { ApiError } from '../../api/client';
import { usePlan } from '../../api/chargingPlan';
import { useChargers, useCreateReservationPlan } from '../../api/reservations';
import type { BookingRequest, Charger, ChargingPlanResult, PlanVariant, WindowParams } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatDateTime, formatPercent, formatWindowRange } from '../../lib/format';
import { zonedToUtc } from '../../lib/timeZone';
import { useTimeZone } from '../../lib/timeZoneContext';

const MAX_PARTS = 3;
const PART_CHOICES = Array.from({ length: MAX_PARTS }, (_, index) => index + 1);

// TEMPORARY DEMO (to be reverted): fake variants, so that all three kinds can be seen on screen.
// Booking is switched off while it is on, so that no real reservation is made from invented data.
function demoPlan(chargers: Charger[]): ChargingPlanResult | null {
  const id = (code: string) => chargers.find((charger) => charger.code === code)?.id;
  const [a, b, c] = [id('LON-01'), id('LON-02'), id('LON-03')];
  if (!a || !b || !c) return null;
  const tomorrow = new Date();
  tomorrow.setUTCHours(0, 0, 0, 0);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const part = (hour: number, hours: number, chargerId: string, cleanShare: number) => ({
    start: new Date(tomorrow.getTime() + hour * 3_600_000).toISOString(),
    end: new Date(tomorrow.getTime() + (hour + hours) * 3_600_000).toISOString(),
    hours,
    chargerId,
    cleanShare,
  });
  return {
    hours: 3,
    sources: ['biomass', 'nuclear', 'hydro', 'wind', 'solar'],
    maxParts: 3,
    readyBy: new Date(tomorrow.getTime() + 24 * 3_600_000).toISOString(),
    searchRange: { until: new Date(tomorrow.getTime() + 24 * 3_600_000).toISOString(), complete: true },
    variants: [
      { kind: 'CONTINUOUS', cleanShare: 60, city: 'London', parts: [part(3, 3, a, 60)] },
      {
        kind: 'WITH_BREAKS',
        cleanShare: 66.5,
        city: 'London',
        parts: [part(1, 2, a, 64), part(12, 1, a, 71)],
      },
      {
        kind: 'WITH_CHARGER_CHANGE',
        cleanShare: 71.3,
        city: 'London',
        parts: [part(1, 1, a, 66), part(5, 1, b, 70), part(13, 1, c, 78)],
      },
    ],
  };
}

interface PlanPanelProps {
  params: WindowParams;
  // A plan of one block is an ordinary reservation, so it goes through the booking form.
  onBook?: (booking: BookingRequest) => void;
}

// "2026-12-05T14:30" as typed in the field is a time on the wall clock of the chosen zone.
function readyByInstant(value: string, timeZone: string): { iso: string | null } | { invalid: true } {
  if (value === '') return { iso: null };
  const [date = '', time = ''] = value.split('T');
  const [hour, minute] = time.split(':').map(Number);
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
  const { t, locale } = useI18n();
  const { timeZone } = useTimeZone();
  const [readyBy, setReadyBy] = useState('');
  const [maxParts, setMaxParts] = useState(MAX_PARTS);

  const ready = readyByInstant(readyBy, timeZone);
  const plan = usePlan('iso' in ready ? { ...params, readyBy: ready.iso, maxParts } : null);
  const chargers = useChargers();
  const book = useCreateReservationPlan();
  const demo = chargers.data ? demoPlan(chargers.data) : null;
  const data = demo ?? plan.data;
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

  const baseline = data?.variants[0]?.kind === 'CONTINUOUS' ? data.variants[0].cleanShare : null;

  return (
    <div className="plan">
      <h3>{t('plan.title')}</h3>
      {demo && <p className="warning">DEMO: wymyślone dane, rezerwacja wyłączona.</p>}
      <p className="hint">{t('plan.intro')}</p>

      <div className="plan__controls">
        <div className="field">
          <label htmlFor="plan-ready-by">{t('plan.readyBy')}</label>
          <input
            id="plan-ready-by"
            type="datetime-local"
            value={readyBy}
            onChange={(event) => setReadyBy(event.target.value)}
          />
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

      {data && !data.searchRange.complete && (
        <p className="warning" role="note">
          {t('plan.partialForecast', {
            until: formatDateTime(data.searchRange.until, timeZone, locale),
          })}
        </p>
      )}

      <div className="plan__variants">
        {data?.variants.map((variant) => (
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
                    range: formatWindowRange(part.start, part.end, timeZone, locale),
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
                disabled={book.isPending || demo !== null}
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
