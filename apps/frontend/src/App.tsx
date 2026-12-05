import { useState } from 'react';
import type { BookingRequest } from './api/types';
import { ChargingWindowSection } from './features/charging-window/ChargingWindowSection';
import { EnergyMixSection } from './features/energy-mix/EnergyMixSection';
import { ReservationsSection } from './features/reservations/ReservationsSection';
import { prefillFromWindow, type Prefill } from './features/reservations/slot';
import { SourceStatsSection } from './features/source-stats/SourceStatsSection';
import { DEFAULT_TIME_ZONE } from './lib/timeZone';

export function App() {
  const [prefill, setPrefill] = useState<Prefill | null>(null);

  const book = ({ start, hours, chargerId }: BookingRequest) =>
    setPrefill((current) =>
      prefillFromWindow({ start }, hours, DEFAULT_TIME_ZONE, (current?.id ?? 0) + 1, chargerId),
    );

  return (
    <main className="page">
      <h1>EV Charging Planner</h1>
      <EnergyMixSection />
      <ChargingWindowSection onBook={book} />
      <ReservationsSection prefill={prefill} />
      <SourceStatsSection />
    </main>
  );
}
