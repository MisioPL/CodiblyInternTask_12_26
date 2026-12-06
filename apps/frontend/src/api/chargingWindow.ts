import { useQuery } from '@tanstack/react-query';
import { CLEAN_SOURCES } from '../lib/sources';
import { FIVE_MINUTES_MS } from '../lib/time';
import { apiGet } from './client';
import { availableWindowSchema, chargingWindowSchema } from './schemas';
import type { WindowParams } from './types';


function windowQuery({ hours, sources }: WindowParams): string {
  const query = new URLSearchParams({ hours: String(hours) });
  if (sources.length !== CLEAN_SOURCES.length) {
    query.set('sources', sources.join(','));
  }
  return query.toString();
}

export function buildWindowPath(params: WindowParams): string {
  return `/api/charging-window?${windowQuery(params)}`;
}

export function buildAvailablePath(params: WindowParams): string {
  return `/api/charging-window/available?${windowQuery(params)}`;
}

export const AVAILABLE_WINDOW_KEY = ['charging-window', 'available'] as const;

// Depends on reservations, which anybody can change, so it goes stale quickly.
export function useAvailableWindow(params: WindowParams | null) {
  return useQuery({
    queryKey: [...AVAILABLE_WINDOW_KEY, params],
    queryFn: ({ signal }) => {
      if (!params) throw new Error('Charging window params are required');
      return apiGet(buildAvailablePath(params), availableWindowSchema, signal);
    },
    enabled: params !== null,
    staleTime: 15_000,
  });
}

export function useChargingWindow(params: WindowParams | null) {
  return useQuery({
    queryKey: ['charging-window', params],
    queryFn: ({ signal }) => {
      if (!params) throw new Error('Charging window params are required');
      return apiGet(buildWindowPath(params), chargingWindowSchema, signal);
    },
    enabled: params !== null,
    staleTime: FIVE_MINUTES_MS,
  });
}
