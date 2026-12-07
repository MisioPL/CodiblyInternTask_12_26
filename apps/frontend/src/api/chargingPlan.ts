import { useQuery } from '@tanstack/react-query';
import { CLEAN_SOURCES } from '../lib/sources';
import { apiGet } from './client';
import { chargingPlanSchema } from './schemas';
import type { PlanParams } from './types';

export const PLAN_KEY = ['charging-plan'] as const;

export function buildPlanPath({ hours, sources, readyBy, from, city, maxParts }: PlanParams): string {
  const query = new URLSearchParams({ hours: String(hours), maxParts: String(maxParts) });
  if (sources.length !== CLEAN_SOURCES.length) query.set('sources', sources.join(','));
  if (readyBy) query.set('readyBy', readyBy);
  if (from) query.set('from', from);
  if (city) query.set('city', city);
  return `/api/charging-plan?${query.toString()}`;
}

// Depends on reservations, which anybody can change, so it goes stale quickly.
export function usePlan(params: PlanParams | null) {
  return useQuery({
    queryKey: [...PLAN_KEY, params],
    queryFn: ({ signal }) => {
      if (!params) throw new Error('Plan params are required');
      return apiGet(buildPlanPath(params), chargingPlanSchema, signal);
    },
    enabled: params !== null,
    staleTime: 15_000,
  });
}
