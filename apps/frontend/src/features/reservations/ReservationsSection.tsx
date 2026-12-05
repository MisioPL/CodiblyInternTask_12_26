import { lazy, Suspense, useEffect, useRef } from 'react';
import { ReservationForm } from './ReservationForm';
import { ReservationList } from './ReservationList';
import type { Prefill } from './slot';

// FullCalendar is a large dependency, so it loads only when this section is rendered.
const ReservationsCalendar = lazy(() => import('./ReservationsCalendar'));

export function ReservationsSection({ prefill = null }: { prefill?: Prefill | null }) {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (prefill) sectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [prefill]);

  return (
    <section ref={sectionRef} aria-labelledby="reservations-title">
      <h2 id="reservations-title">Rezerwacja ładowarki</h2>
      <ReservationForm key={prefill?.id ?? 0} prefill={prefill} />
      <ReservationList />
      <Suspense fallback={<p role="status">Ładowanie kalendarza…</p>}>
        <ReservationsCalendar />
      </Suspense>
    </section>
  );
}
