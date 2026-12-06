import { useQuery } from '@tanstack/react-query';
import { FIVE_MINUTES_MS } from '../lib/time';
import { apiGet } from './client';
import { energyIntervalsSchema, energyMixSchema } from './schemas';

export function useEnergyMix() {
  return useQuery({
    queryKey: ['energy', 'mix'],
    queryFn: ({ signal }) => apiGet('/api/energy/mix', energyMixSchema, signal),
    staleTime: FIVE_MINUTES_MS,
  });
}

// One query for the intervals, shared by everything that reads them, so it is asked for once.
const intervalsQuery = {
  queryKey: ['energy', 'intervals'],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    apiGet('/api/energy/intervals', energyIntervalsSchema, signal),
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
