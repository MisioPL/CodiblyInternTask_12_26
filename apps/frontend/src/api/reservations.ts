import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { FIVE_MINUTES_MS } from '../lib/time';
import { AVAILABLE_WINDOW_KEY } from './chargingWindow';
import { PLAN_KEY } from './chargingPlan';
import { apiDelete, apiGet, apiPost } from './client';
import {
  calendarSchema,
  chargersSchema,
  reservationPlanResultSchema,
  reservationSchema,
  reservationsSchema,
} from './schemas';
import type { NewReservation, NewReservationPlan, Reservation } from './types';

const MINE_KEY = ['reservations', 'mine'] as const;

// A reservation changes the lists, the calendar and which chargers a window or a plan can use.
function invalidateAfterChange(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['reservations'] }),
    queryClient.invalidateQueries({ queryKey: AVAILABLE_WINDOW_KEY }),
    queryClient.invalidateQueries({ queryKey: PLAN_KEY }),
  ]);
}

export function useChargers() {
  return useQuery({
    queryKey: ['chargers'],
    queryFn: async ({ signal }) =>
      (await apiGet('/api/chargers', chargersSchema, signal)).chargers,
    staleTime: 2 * FIVE_MINUTES_MS,
  });
}

export function useMyReservations() {
  return useQuery({
    queryKey: MINE_KEY,
    queryFn: async ({ signal }) =>
      (await apiGet('/api/reservations', reservationsSchema, signal, true)).reservations,
  });
}

// Everyone's occupied slots overlapping [from, to); `null` leaves the query off.
export function useCalendar(range: { from: Date; to: Date } | null) {
  return useQuery({
    queryKey: ['reservations', 'calendar', range?.from.toISOString(), range?.to.toISOString()],
    queryFn: async ({ signal }) => {
      if (!range) throw new Error('Calendar range is required');
      const query = new URLSearchParams({
        from: range.from.toISOString(),
        to: range.to.toISOString(),
      });
      return (
        await apiGet(`/api/reservations/calendar?${query.toString()}`, calendarSchema, signal, true)
      ).reservations;
    },
    enabled: range !== null,
    staleTime: 15_000,
  });
}

export function useCreateReservation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reservation: NewReservation) => apiPost('/api/reservations', reservation, reservationSchema),
    onSettled: () => invalidateAfterChange(queryClient),
  });
}

// Reserves all the parts of a plan, or none of them.
export function useCreateReservationPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (plan: NewReservationPlan) =>
      apiPost('/api/reservation-plans', plan, reservationPlanResultSchema),
    onSettled: () => invalidateAfterChange(queryClient),
  });
}

// The reservation (with the rest of its plan) disappears from the list at once and comes back if
// the server refuses.
export function useCancelReservation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiDelete(`/api/reservations/${id}`),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: MINE_KEY });
      const previous = queryClient.getQueryData<Reservation[]>(MINE_KEY);
      // Cancelling one part of a plan cancels the whole plan, as the server does.
      const planId = previous?.find((reservation) => reservation.id === id)?.planId ?? null;
      queryClient.setQueryData<Reservation[]>(MINE_KEY, (current) =>
        current?.filter(
          (reservation) => reservation.id !== id && (planId === null || reservation.planId !== planId),
        ),
      );
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(MINE_KEY, context.previous);
    },
    onSettled: () => invalidateAfterChange(queryClient),
  });
}
