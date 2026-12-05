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

export function useEnergyIntervals() {
  return useQuery({
    queryKey: ['energy', 'intervals'],
    queryFn: ({ signal }) => apiGet<EnergyIntervals>('/api/energy/intervals', signal),
    staleTime: FIVE_MINUTES_MS,
  });
}

// The end of the forecast: the latest moment any interval covers. Null until data arrives.
export function useForecastEnd() {
  return useQuery({
    queryKey: ['energy', 'intervals'],
    queryFn: ({ signal }) => apiGet<EnergyIntervals>('/api/energy/intervals', signal),
    staleTime: FIVE_MINUTES_MS,
    select: (data) =>
      data.intervals.reduce<Date | null>((latest, interval) => {
        const end = new Date(interval.to);
        return latest === null || end > latest ? end : latest;
      }, null),
  });
}
