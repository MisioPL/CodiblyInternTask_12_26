import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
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
import type { z } from 'zod';
import type { NewReservation, NewReservationPlan, Reservation } from './types';

const MINE_KEY = ['reservations', 'mine'] as const;
// The page size the backend uses by default (shared/domain.json keeps both in step).
export const MINE_PAGE_SIZE = 50;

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
    queryFn: async ({ signal }) => (await apiGet('/api/chargers', chargersSchema, signal)).chargers,
    staleTime: 2 * FIVE_MINUTES_MS,
  });
}

type ReservationPage = z.infer<typeof reservationsSchema>;
type MineData = InfiniteData<ReservationPage, number>;

// The user's reservations, one page at a time; `data` is every page loaded so far.
export function useMyReservations() {
  const query = useInfiniteQuery({
    queryKey: MINE_KEY,
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) =>
      apiGet(
        `/api/reservations?limit=${MINE_PAGE_SIZE}&offset=${pageParam}`,
        reservationsSchema,
        signal,
        true,
      ),
    getNextPageParam: (last) =>
      last.offset + last.reservations.length < last.total
        ? last.offset + last.reservations.length
        : undefined,
    select: (data) => data.pages.flatMap((page) => page.reservations),
  });
  return query;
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
      return (await apiGet(`/api/reservations/calendar?${query.toString()}`, calendarSchema, signal, true))
        .reservations;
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
      const previous = queryClient.getQueryData<MineData>(MINE_KEY);
      // Cancelling one part of a plan cancels the parts that have not begun, as the server does.
      const cancelled = previous?.pages
        .flatMap((page) => page.reservations)
        .find((reservation) => reservation.id === id);
      const now = Date.now();
      const goes = (reservation: Reservation) =>
        reservation.id === id ||
        (cancelled?.planId != null &&
          reservation.planId === cancelled.planId &&
          new Date(reservation.start).getTime() > now);
      queryClient.setQueryData<MineData>(
        MINE_KEY,
        (current) =>
          current && {
            ...current,
            pages: current.pages.map((page) => ({
              ...page,
              reservations: page.reservations.filter((reservation) => !goes(reservation)),
            })),
          },
      );
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(MINE_KEY, context.previous);
    },
    onSettled: () => invalidateAfterChange(queryClient),
  });
}
