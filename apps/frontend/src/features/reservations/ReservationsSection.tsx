import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Collapsible } from '../../components/Collapsible';
import { AccountPanel } from '../account/AccountPanel';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { ReservationForm } from './ReservationForm';
import { ReservationList } from './ReservationList';
import { ReservationsGantt } from './ReservationsGantt';
import type { Prefill } from './slot';

// FullCalendar is a large dependency, so it loads only when this section is rendered.
const ReservationsCalendar = lazy(() => import('./ReservationsCalendar'));

const FIRST_FIELD = '#reservation-city';

export function ReservationsSection({ prefill = null }: { prefill?: Prefill | null }) {
  const { t } = useI18n();
  const sectionRef = useRef<HTMLElement>(null);
  // A booked window fills the form, so the form has to be open (adjusted while rendering).
  const [formOpen, setFormOpen] = useState(true);
  const [openedFor, setOpenedFor] = useState(0);
  if (prefill && prefill.id !== openedFor) {
    setOpenedFor(prefill.id);
    setFormOpen(true);
  }

  // Booking a found window fills the form below it. The page scrolls there, and the focus goes to
  // the first field of the form too: otherwise a keyboard or screen reader user stays on the
  // button they pressed, far above, and does not know that anything happened.
  useEffect(() => {
    if (!prefill) return;
    sectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    sectionRef.current?.querySelector<HTMLElement>(FIRST_FIELD)?.focus({ preventScroll: true });
  }, [prefill]);

  return (
    <section ref={sectionRef} aria-labelledby="reservations-title">
      <Collapsible
        level={2}
        headingId="reservations-title"
        title={t('reservation.title')}
        open={formOpen}
        onOpenChange={setFormOpen}
      >
        <AccountPanel />
        <ReservationForm key={prefill?.id ?? 0} prefill={prefill} />
      </Collapsible>
      <ReservationList />
      <ReservationsGantt jump={prefill} />
      <Suspense fallback={<Skeleton label={t('calendar.loading')} height={320} />}>
        <ReservationsCalendar jump={prefill} />
      </Suspense>
    </section>
  );
}
