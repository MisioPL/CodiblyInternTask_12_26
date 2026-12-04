import { useState } from 'react';
import { useEnergyIntervals } from '../../api/energy';
import type { Fuel } from '../../api/types';
import { getErrorMessage } from '../../lib/errorMessages';
import { dayStarts, summarize, toSourcePoints } from '../../lib/stats';
import { SourceSelector } from './SourceSelector';
import { SourceStatsChart } from './SourceStatsChart';
import { SourceSummary } from './SourceSummary';

const DEFAULT_FUEL: Fuel = 'wind';

export function SourceStatsSection() {
  const [fuel, setFuel] = useState<Fuel>(DEFAULT_FUEL);
  const { data, error, isPending, isError, isFetching, refetch } = useEnergyIntervals();

  const points = data ? toSourcePoints(data.intervals, fuel) : [];
  const summary = summarize(points);

  return (
    <section aria-labelledby="source-stats-title">
      <h2 id="source-stats-title">Statystyki źródła energii</h2>
      <SourceSelector value={fuel} onChange={setFuel} />

      {isPending && <p role="status">Ładowanie danych…</p>}
      {isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(error)}</p>
          <button type="button" onClick={() => void refetch()} disabled={isFetching}>
            Spróbuj ponownie
          </button>
        </div>
      )}
      {data && summary && (
        <>
          <SourceSummary summary={summary} />
          <SourceStatsChart fuel={fuel} points={points} days={dayStarts(data.intervals)} />
        </>
      )}
      {data && !summary && <p role="status">Brak danych do wyświetlenia.</p>}
    </section>
  );
}
