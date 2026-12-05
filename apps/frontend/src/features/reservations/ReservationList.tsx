import { useCancelReservation, useMyReservations } from '../../api/reservations';
import type { Reservation } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';

function ReservationItem({
  reservation,
  onCancel,
  disabled,
}: {
  reservation: Reservation;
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
          aria-label={t('reservations.cancelLabel', { code: charger.code, range })}
          onClick={() => onCancel(reservation.id)}
        >
          {t('reservations.cancel')}
        </button>
      )}
    </li>
  );
}

export function ReservationList() {
  const { t } = useI18n();
  const { data, error, isPending, isError, isFetching, refetch } = useMyReservations();
  const cancel = useCancelReservation();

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
              disabled={cancel.isPending}
              onCancel={(id) => cancel.mutate(id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
