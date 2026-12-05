import { useState } from 'react';
import { useAvailableWindow, useChargingWindow } from '../../api/chargingWindow';
import type { BookingRequest, WindowParams } from '../../api/types';
import { getErrorMessage } from '../../lib/errorMessages';
import { AvailabilityPanel } from './AvailabilityPanel';
import { ChargingWindowForm } from './ChargingWindowForm';
import { WindowContextChart } from './WindowContextChart';
import { WindowResult } from './WindowResult';

interface ChargingWindowSectionProps {
  onBook?: (booking: BookingRequest) => void;
}

export function ChargingWindowSection({ onBook }: ChargingWindowSectionProps) {
  const [params, setParams] = useState<WindowParams | null>(null);
  const { data, error, isFetching, isError, refetch } = useChargingWindow(params);
  const availability = useAvailableWindow(params);
  const available = availability.data;
  // When the ideal window is taken, the chart marks the best free one and outlines the ideal.
  const showFree = available && !available.ideal.available && available.bestAvailable;

  return (
    <section aria-labelledby="charging-window-title">
      <h2 id="charging-window-title">Najlepsze okno ładowania</h2>
      <ChargingWindowForm onSubmit={setParams} isLoading={isFetching} />

      {isFetching && !data && <p role="status">Szukam najlepszego okna…</p>}
      {isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(error)}</p>
          <button type="button" onClick={() => void refetch()} disabled={isFetching}>
            Spróbuj ponownie
          </button>
        </div>
      )}
      {data && !isError && (
        <>
          <WindowResult result={data} onBook={onBook} />
          <WindowContextChart
            context={data.context}
            start={showFree ? showFree.start : data.start}
            end={showFree ? showFree.end : data.end}
            outline={showFree ? { start: data.start, end: data.end } : undefined}
          />
          <AvailabilityPanel
            availability={availability.data}
            error={availability.error}
            isPending={availability.isPending}
            onRetry={() => void availability.refetch()}
            onBook={onBook}
          />
        </>
      )}
    </section>
  );
}
