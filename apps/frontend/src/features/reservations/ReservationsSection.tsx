import { ReservationForm } from './ReservationForm';
import { ReservationList } from './ReservationList';

export function ReservationsSection() {
  return (
    <section aria-labelledby="reservations-title">
      <h2 id="reservations-title">Rezerwacja ładowarki</h2>
      <ReservationForm />
      <ReservationList />
    </section>
  );
}
