import { useState } from 'react';
import { useCancelReservation, useMyReservations } from '../../api/reservations';
import type { Reservation } from '../../api/types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';
import { useNow } from '../../lib/useNow';

// Where a reservation sits among the parts of its plan, in time order.
interface PlanPosition {
  part: number;
  total: number;
}

function planPositions(reservations: Reservation[]): Map<string, PlanPosition> {
  const byPlan = new Map<string, Reservation[]>();
  for (const reservation of reservations) {
    if (reservation.planId)
      byPlan.set(reservation.planId, [...(byPlan.get(reservation.planId) ?? []), reservation]);
  }
  const positions = new Map<string, PlanPosition>();
  for (const parts of byPlan.values()) {
    [...parts]
      .sort((a, b) => a.start.localeCompare(b.start))
      .forEach((reservation, index) =>
        positions.set(reservation.id, { part: index + 1, total: parts.length }),
      );
  }
  return positions;
}

function ReservationItem({
  reservation,
  position,
  now,
  onCancel,
  disabled,
}: {
  reservation: Reservation;
  now: Date;
  position: PlanPosition | undefined;
  onCancel: (id: string) => void;
  disabled: boolean;
}) {
  const { timeZone } = useTimeZone();
  const { t } = useI18n();
  const over = new Date(reservation.end).getTime() <= now.getTime();
  // A reservation that has begun is history: the server refuses to cancel it.
  const started = new Date(reservation.start).getTime() <= now.getTime();
  const range = formatWindowRange(reservation.start, reservation.end, timeZone);
  const { charger } = reservation;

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

export function ReservationList() {
  const { t } = useI18n();
  const { data, error, isPending, isError, isFetching, refetch } = useMyReservations();
  const cancel = useCancelReservation();
  const now = useNow();
  const positions = planPositions(data ?? []);
  const [asking, setAsking] = useState<Reservation | null>(null);
  const askedPosition = asking ? positions.get(asking.id) : undefined;

  return (
    <div className="reservation-list">
      <h3>{t('reservations.mine')}</h3>
      {isPending && <Skeleton label={t('reservations.loading')} height={56} />}
      {isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(error, t)}</p>
          <button type="button" onClick={() => void refetch()} disabled={isFetching}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {cancel.isError && (
        <p role="alert" className="warning">
          {t('reservations.cancelFailed')} {getErrorMessage(cancel.error, t)}
        </p>
      )}
      {asking && (
        <CancelDialog
          reservation={asking}
          total={askedPosition?.total ?? null}
          onConfirm={() => {
            cancel.mutate(asking.id);
            setAsking(null);
          }}
          onCancel={() => setAsking(null)}
        />
      )}
      {data && data.length === 0 && <p className="hint">{t('reservations.none')}</p>}
      {data && data.length > 0 && (
        <ul>
          {data.map((reservation) => (
            <ReservationItem
              key={reservation.id}
              reservation={reservation}
              position={positions.get(reservation.id)}
              now={now}
              disabled={cancel.isPending}
              onCancel={(id) => setAsking(data.find((item) => item.id === id) ?? null)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
