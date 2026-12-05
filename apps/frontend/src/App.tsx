import { useState } from 'react';
import type { BookingRequest } from './api/types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ServerWakeNotice } from './components/ServerWakeNotice';
import { ChargingWindowSection } from './features/charging-window/ChargingWindowSection';
import { EnergyMixSection } from './features/energy-mix/EnergyMixSection';
import { ReservationsSection } from './features/reservations/ReservationsSection';
import { prefillFromWindow, type Prefill } from './features/reservations/slot';
import { Settings } from './features/settings/Settings';
import { SourceStatsSection } from './features/source-stats/SourceStatsSection';
import { useI18n } from './i18n/I18nContext';
import { useTimeZone } from './lib/timeZoneContext';

export function App() {
  const { timeZone } = useTimeZone();
  const { t } = useI18n();
  const [prefill, setPrefill] = useState<Prefill | null>(null);

  const book = ({ start, hours, chargerId }: BookingRequest) =>
    setPrefill((current) =>
      prefillFromWindow({ start }, hours, timeZone, (current?.id ?? 0) + 1, chargerId),
    );

  return (
    <main className="page">
      <header className="page-header">
        <h1>{t('app.title')}</h1>
        <Settings />
      </header>
      <ServerWakeNotice />
      <ErrorBoundary>
        <EnergyMixSection />
      </ErrorBoundary>
      <ErrorBoundary>
        <ChargingWindowSection onBook={book} />
      </ErrorBoundary>
      <ErrorBoundary>
        <ReservationsSection prefill={prefill} />
      </ErrorBoundary>
      <ErrorBoundary>
        <SourceStatsSection />
      </ErrorBoundary>
    </main>
  );
}
