import { lazy, Suspense, useEffect, useRef } from 'react';
import { AccountPanel } from '../account/AccountPanel';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { ReservationForm } from './ReservationForm';
import { ReservationList } from './ReservationList';
import { ReservationsGantt } from './ReservationsGantt';
import type { Prefill } from './slot';

// FullCalendar is a large dependency, so it loads only when this section is rendered.
const ReservationsCalendar = lazy(() => import('./ReservationsCalendar'));

export function ReservationsSection({ prefill = null }: { prefill?: Prefill | null }) {
  const { t } = useI18n();
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (prefill) sectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [prefill]);

  return (
    <section ref={sectionRef} aria-labelledby="reservations-title">
      <h2 id="reservations-title">{t('reservation.title')}</h2>
      <AccountPanel />
      <ReservationForm key={prefill?.id ?? 0} prefill={prefill} />
      <ReservationList />
      <ReservationsGantt />
      <Suspense fallback={<Skeleton label={t('calendar.loading')} height={320} />}>
        <ReservationsCalendar />
      </Suspense>
    </section>
  );
}
