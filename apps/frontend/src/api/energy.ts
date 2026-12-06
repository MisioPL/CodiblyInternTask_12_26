import { useQuery } from '@tanstack/react-query';
import { apiGet } from './client';
import type { EnergyIntervals, EnergyMix } from './types';

const FIVE_MINUTES_MS = 5 * 60_000;

export function useEnergyMix() {
  return useQuery({
    queryKey: ['energy', 'mix'],
    queryFn: ({ signal }) => apiGet<EnergyMix>('/api/energy/mix', signal),
    staleTime: FIVE_MINUTES_MS,
  });
}

// One query for the intervals, shared by everything that reads them, so it is asked for once.
const intervalsQuery = {
  queryKey: ['energy', 'intervals'],
  queryFn: ({ signal }: { signal: AbortSignal }) => apiGet<EnergyIntervals>('/api/energy/intervals', signal),
  staleTime: FIVE_MINUTES_MS,
} as const;

export function useEnergyIntervals() {
  return useQuery(intervalsQuery);
}

// The end of the forecast: the latest moment any interval covers. Null until data arrives.
export function useForecastEnd() {
  return useQuery({
    ...intervalsQuery,
    select: (data) =>
      data.intervals.reduce<Date | null>((latest, interval) => {
        const end = new Date(interval.to);
        return latest === null || end > latest ? end : latest;
      }, null),
  });
}
