import { useQuery } from '@tanstack/react-query';
import { apiGet } from './client';
import type { EnergyMix } from './types';

const FIVE_MINUTES_MS = 5 * 60_000;

export function useEnergyMix() {
  return useQuery({
    queryKey: ['energy', 'mix'],
    queryFn: ({ signal }) => apiGet<EnergyMix>('/api/energy/mix', signal),
    staleTime: FIVE_MINUTES_MS,
  });
}
