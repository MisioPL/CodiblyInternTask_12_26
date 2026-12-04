import { ChargingWindowSection } from './features/charging-window/ChargingWindowSection';
import { EnergyMixSection } from './features/energy-mix/EnergyMixSection';
import { SourceStatsSection } from './features/source-stats/SourceStatsSection';

export function App() {
  return (
    <main className="page">
      <h1>EV Charging Planner</h1>
      <EnergyMixSection />
      <ChargingWindowSection />
      <SourceStatsSection />
    </main>
  );
}
