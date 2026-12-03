import { useQuery } from '@tanstack/react-query';
import { CLEAN_SOURCES } from '../lib/sources';
import { apiGet } from './client';
import type { ChargingWindowResult, WindowParams } from './types';

const FIVE_MINUTES_MS = 5 * 60_000;

export function buildWindowPath({ hours, sources }: WindowParams): string {
  const query = new URLSearchParams({ hours: String(hours) });
  if (sources.length !== CLEAN_SOURCES.length) {
    query.set('sources', sources.join(','));
  }
  return `/api/charging-window?${query.toString()}`;
}

export function useChargingWindow(params: WindowParams | null) {
  return useQuery({
    queryKey: ['charging-window', params],
    queryFn: ({ signal }) => {
      if (!params) throw new Error('Charging window params are required');
      return apiGet<ChargingWindowResult>(buildWindowPath(params), signal);
    },
    enabled: params !== null,
    staleTime: FIVE_MINUTES_MS,
  });
}
