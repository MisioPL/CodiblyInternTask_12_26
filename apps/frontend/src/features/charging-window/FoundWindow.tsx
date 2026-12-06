import { useAvailableWindow } from '../../api/chargingWindow';
import type { BookingRequest, ChargingWindowResult, WindowParams } from '../../api/types';
import { AvailabilityPanel } from './AvailabilityPanel';
import { PlanPanel } from './PlanPanel';
import { WindowContextChart } from './WindowContextChart';
import { WindowResult } from './WindowResult';

interface FoundWindowProps {
  result: ChargingWindowResult;
  params: WindowParams;
  onBook?: (booking: BookingRequest) => void;
}

// Everything shown once the window is found: the result, the chart around it, which chargers are
// free for it and the plans with breaks.
export function FoundWindow({ result, params, onBook }: FoundWindowProps) {
  const availability = useAvailableWindow(params);
  const available = availability.data;
  // When the ideal window is taken, the chart marks the best free one and outlines the ideal.
  const showFree = available && !available.ideal.available && available.bestAvailable;

  return (
    <>
      <WindowResult result={result} onBook={onBook} />
      <WindowContextChart
        context={result.context}
        start={showFree ? showFree.start : result.start}
        end={showFree ? showFree.end : result.end}
        outline={showFree ? { start: result.start, end: result.end } : undefined}
      />
      <AvailabilityPanel
        availability={availability.data}
        error={availability.error}
        isPending={availability.isPending}
        onRetry={() => void availability.refetch()}
        onBook={onBook}
      />
      <PlanPanel params={params} onBook={onBook} />
    </>
  );
}
