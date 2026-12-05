import { lazy, Suspense } from 'react';
import { ReservationForm } from './ReservationForm';
import { ReservationList } from './ReservationList';

// FullCalendar is a large dependency, so it loads only when this section is rendered.
const ReservationsCalendar = lazy(() => import('./ReservationsCalendar'));

export function ReservationsSection() {
  return (
    <section aria-labelledby="reservations-title">
      <h2 id="reservations-title">Rezerwacja ładowarki</h2>
      <ReservationForm />
      <ReservationList />
      <Suspense fallback={<p role="status">Ładowanie kalendarza…</p>}>
        <ReservationsCalendar />
      </Suspense>
    </section>
  );
}
