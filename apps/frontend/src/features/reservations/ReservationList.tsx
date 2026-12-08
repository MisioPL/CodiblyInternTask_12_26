import { useState } from 'react';
import { Collapsible } from '../../components/Collapsible';
import { ErrorBlock } from '../../components/ErrorBlock';
import { useCancelReservation, useMyReservations } from '../../api/reservations';
import type { Reservation } from '../../api/types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Skeleton } from '../../components/Skeleton';
import { SuccessMessage } from '../../components/SuccessMessage';
// from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';
import { useNow } from '../../lib/useNow';

function ReservationItem({
  reservation,
  now,
  onCancel,
  disabled,
}: {
  reservation: Reservation;
  now: Date;
  onCancel: (id: string) => void;
  disabled: boolean;
}) {
  const { timeZone } = useTimeZone();
  const { t } = useI18n();
  const over = new Date(reservation.end).getTime() <= now.getTime();
  // A reservation that has begun is history: the server refuses to cancel it.
  const started = new Date(reservation.start).getTime() <= now.getTime();
  const range = formatWindowRange(reservation.start, reservation.end, timeZone);
  const { charger, plan: position } = reservation;

  return (
    <li className={over ? 'reservation reservation--over' : 'reservation'}>
      <div>
        <strong>{charger.code}</strong> · {charger.name}
        <div className="hint">{charger.location}</div>
        {position && (
          <div className="hint">{t('reservations.plan', { n: position.part, total: position.total })}</div>
        )}
        <div>
          {range} · {t('common.hours', { n: reservation.hours })}
        </div>
      </div>
      {started ? (
        <span className="hint">{t(over ? 'reservations.over' : 'reservations.inProgress')}</span>
      ) : (
        <button
          type="button"
          className="secondary"
          disabled={disabled}
          aria-label={t(position ? 'reservations.cancelPlanLabel' : 'reservations.cancelLabel', {
            code: charger.code,
            range,
          })}
          title={position ? t('reservations.cancelPlanHint') : undefined}
          onClick={() => onCancel(reservation.id)}
        >
          {position ? t('reservations.cancelPlan') : t('reservations.cancel')}
        </button>
      )}
    </li>
  );
}

// The question before a reservation, or all the parts of a plan, is cancelled.
export function CancelDialog({
  reservation,
  total,
  onConfirm,
  onCancel,
}: {
  reservation: Reservation;
  // How many parts the plan has; null for a reservation that is not part of one.
  total: number | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { timeZone } = useTimeZone();
  const { t } = useI18n();
  const values = {
    code: reservation.charger.code,
    range: formatWindowRange(reservation.start, reservation.end, timeZone),
    total: total ?? 0,
  };
  return (
    <ConfirmDialog
      title={t('confirm.cancelTitle')}
      confirmLabel={t('confirm.cancelYes')}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>{t(total ? 'confirm.cancelPlanText' : 'confirm.cancelText', values)}</p>
    </ConfirmDialog>
  );
}

// What is still to come or going on first (the nearest on top), then what is over.
function nearestFirst(list: readonly Reservation[], now: Date): Reservation[] {
  const isOver = (reservation: Reservation) => new Date(reservation.end).getTime() <= now.getTime();
  const byStart = (a: Reservation, b: Reservation) =>
    new Date(a.start).getTime() - new Date(b.start).getTime();
  return [...list.filter((item) => !isOver(item)).sort(byStart), ...list.filter(isOver)];
}

export function ReservationList() {
  const { t } = useI18n();
  const {
    data,
    error,
    isPending,
    isError,
    isFetching,
    refetch,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useMyReservations();
  const cancel = useCancelReservation();
  const now = useNow();
  const [asking, setAsking] = useState<Reservation | null>(null);
  // What was cancelled last, to say so: a reservation, or the parts of a plan that had not begun.
  const [cancelled, setCancelled] = useState<'one' | 'plan'>('one');

  return (
    <div className="reservation-list">
      <Collapsible level={3} title={t('reservations.mine')}>
        {isPending && <Skeleton label={t('reservations.loading')} height={56} />}
        {isError && <ErrorBlock error={error} onRetry={() => void refetch()} retrying={isFetching} />}
        {cancel.isError && (
          <p role="alert" className="warning">
            {t('reservations.cancelFailed')} {getErrorMessage(cancel.error, t)}
          </p>
        )}
        {cancel.isSuccess && (
          <SuccessMessage>
            {t(cancelled === 'plan' ? 'reservations.planCancelled' : 'reservations.cancelled')}
          </SuccessMessage>
        )}
        {asking && (
          <CancelDialog
            reservation={asking}
            total={asking.plan?.total ?? null}
            onConfirm={() => {
              setCancelled(asking.plan ? 'plan' : 'one');
              cancel.mutate(asking.id);
              setAsking(null);
            }}
            onCancel={() => setAsking(null)}
          />
        )}
        {data && data.length === 0 && <p className="hint">{t('reservations.none')}</p>}
        {data && data.length > 0 && (
          // Three fit in view, the nearest first; the rest, and what is over, is a scroll away.
          <ul tabIndex={0} aria-label={t('reservations.mine')}>
            {nearestFirst(data, now).map((reservation) => (
              <ReservationItem
                key={reservation.id}
                reservation={reservation}
                now={now}
                disabled={cancel.isPending}
                onCancel={(id) => setAsking(data.find((item) => item.id === id) ?? null)}
              />
            ))}
          </ul>
        )}
        {hasNextPage && (
          <button
            type="button"
            className="secondary"
            disabled={isFetchingNextPage}
            onClick={() => void fetchNextPage()}
          >
            {t('reservations.showMore')}
          </button>
        )}
      </Collapsible>
    </div>
  );
}
