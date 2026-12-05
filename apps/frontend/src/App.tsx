import { useState } from 'react';
import type { BookingRequest } from './api/types';
import { ChargingWindowSection } from './features/charging-window/ChargingWindowSection';
import { EnergyMixSection } from './features/energy-mix/EnergyMixSection';
import { ReservationsSection } from './features/reservations/ReservationsSection';
import { prefillFromWindow, type Prefill } from './features/reservations/slot';
import { SourceStatsSection } from './features/source-stats/SourceStatsSection';
import { TimeZoneSwitcher } from './features/settings/TimeZoneSwitcher';
import { useTimeZone } from './lib/timeZoneContext';

export function App() {
  const { timeZone } = useTimeZone();
  const [prefill, setPrefill] = useState<Prefill | null>(null);

  const book = ({ start, hours, chargerId }: BookingRequest) =>
    setPrefill((current) =>
      prefillFromWindow({ start }, hours, timeZone, (current?.id ?? 0) + 1, chargerId),
    );

  return (
    <main className="page">
      <header className="page-header">
        <h1>EV Charging Planner</h1>
        <TimeZoneSwitcher />
      </header>
      <EnergyMixSection />
      <ChargingWindowSection onBook={book} />
      <ReservationsSection prefill={prefill} />
      <SourceStatsSection />
    </main>
  );
}
