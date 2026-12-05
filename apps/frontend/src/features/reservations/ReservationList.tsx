import { useCancelReservation, useMyReservations } from '../../api/reservations';
import type { Reservation } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';

// Where a reservation sits among the parts of its plan, in time order.
interface PlanPosition {
  part: number;
  total: number;
}

function planPositions(reservations: Reservation[]): Map<string, PlanPosition> {
  const byPlan = new Map<string, Reservation[]>();
  for (const reservation of reservations) {
    if (reservation.planId) byPlan.set(reservation.planId, [...(byPlan.get(reservation.planId) ?? []), reservation]);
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
  onCancel,
  disabled,
}: {
  reservation: Reservation;
  position: PlanPosition | undefined;
  onCancel: (id: string) => void;
  disabled: boolean;
}) {
  const { timeZone } = useTimeZone();
  const { t, locale } = useI18n();
  const over = new Date(reservation.end).getTime() <= new Date().getTime();
  const range = formatWindowRange(reservation.start, reservation.end, timeZone, locale);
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
      {over ? (
        <span className="hint">{t('reservations.over')}</span>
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

export function ReservationList() {
  const { t } = useI18n();
  const { data, error, isPending, isError, isFetching, refetch } = useMyReservations();
  const cancel = useCancelReservation();
  const positions = planPositions(data ?? []);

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
      {data && data.length === 0 && <p className="hint">{t('reservations.none')}</p>}
      {data && data.length > 0 && (
        <ul>
          {data.map((reservation) => (
            <ReservationItem
              key={reservation.id}
              reservation={reservation}
              position={positions.get(reservation.id)}
              disabled={cancel.isPending}
              onCancel={(id) => cancel.mutate(id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
