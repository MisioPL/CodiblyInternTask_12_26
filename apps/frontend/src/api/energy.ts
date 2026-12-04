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
