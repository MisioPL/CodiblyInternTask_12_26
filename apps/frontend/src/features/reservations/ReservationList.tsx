import { useCancelReservation, useMyReservations } from '../../api/reservations';
import type { Reservation } from '../../api/types';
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
  const over = new Date(reservation.end).getTime() <= new Date().getTime();
  const range = formatWindowRange(reservation.start, reservation.end, timeZone);
  const { charger } = reservation;

  return (
    <li className={over ? 'reservation reservation--over' : 'reservation'}>
      <div>
        <strong>{charger.code}</strong> · {charger.name}
        <div className="hint">{charger.location}</div>
        <div>
          {range} · {reservation.hours} h
        </div>
      </div>
      {over ? (
        <span className="hint">Zakończona</span>
      ) : (
        <button
          type="button"
          className="secondary"
          disabled={disabled}
          aria-label={`Anuluj rezerwację ${charger.code} ${range}`}
          onClick={() => onCancel(reservation.id)}
        >
          Anuluj
        </button>
      )}
    </li>
  );
}

export function ReservationList() {
  const { data, error, isPending, isError, isFetching, refetch } = useMyReservations();
  const cancel = useCancelReservation();

  return (
    <div className="reservation-list">
      <h3>Moje rezerwacje</h3>
      {isPending && <p role="status">Ładowanie rezerwacji…</p>}
      {isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(error)}</p>
          <button type="button" onClick={() => void refetch()} disabled={isFetching}>
            Spróbuj ponownie
          </button>
        </div>
      )}
      {cancel.isError && (
        <p role="alert" className="warning">
          Nie udało się anulować rezerwacji. {getErrorMessage(cancel.error)}
        </p>
      )}
      {data && data.length === 0 && <p className="hint">Nie masz jeszcze żadnych rezerwacji.</p>}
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
