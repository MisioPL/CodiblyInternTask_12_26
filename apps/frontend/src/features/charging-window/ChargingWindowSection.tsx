import { useState } from 'react';
import { useChargingWindow } from '../../api/chargingWindow';
import type { ChargingWindowResult, WindowParams } from '../../api/types';
import { getErrorMessage } from '../../lib/errorMessages';
import { ChargingWindowForm } from './ChargingWindowForm';
import { WindowContextChart } from './WindowContextChart';
import { WindowResult } from './WindowResult';

interface ChargingWindowSectionProps {
  onBook?: (result: ChargingWindowResult) => void;
}

export function ChargingWindowSection({ onBook }: ChargingWindowSectionProps) {
  const [params, setParams] = useState<WindowParams | null>(null);
  const { data, error, isFetching, isError, refetch } = useChargingWindow(params);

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
          <WindowContextChart context={data.context} start={data.start} end={data.end} />
        </>
      )}
    </section>
  );
}
