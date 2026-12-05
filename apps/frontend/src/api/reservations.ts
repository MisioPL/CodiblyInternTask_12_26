import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { AVAILABLE_WINDOW_KEY } from './chargingWindow';
import { apiDelete, apiGet, apiPost } from './client';
import type { CalendarEntry, Charger, NewReservation, Reservation } from './types';

const MINE_KEY = ['reservations', 'mine'] as const;

// A reservation changes the lists, the calendar and which chargers a window can use.
function invalidateAfterChange(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['reservations'] }),
    queryClient.invalidateQueries({ queryKey: AVAILABLE_WINDOW_KEY }),
  ]);
}

export function useChargers() {
  return useQuery({
    queryKey: ['chargers'],
    queryFn: async ({ signal }) =>
      (await apiGet<{ chargers: Charger[] }>('/api/chargers', signal)).chargers,
    staleTime: 10 * 60_000,
  });
}

export function useMyReservations() {
  return useQuery({
    queryKey: MINE_KEY,
    queryFn: async ({ signal }) =>
      (await apiGet<{ reservations: Reservation[] }>('/api/reservations', signal, true)).reservations,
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
        await apiGet<{ reservations: CalendarEntry[] }>(
          `/api/reservations/calendar?${query.toString()}`,
          signal,
          true,
        )
      ).reservations;
    },
    enabled: range !== null,
    staleTime: 15_000,
  });
}

export function useCreateReservation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reservation: NewReservation) => apiPost<Reservation>('/api/reservations', reservation),
    onSettled: () => invalidateAfterChange(queryClient),
  });
}

// The reservation disappears from the list at once and comes back if the server refuses.
export function useCancelReservation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiDelete(`/api/reservations/${id}`),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: MINE_KEY });
      const previous = queryClient.getQueryData<Reservation[]>(MINE_KEY);
      queryClient.setQueryData<Reservation[]>(MINE_KEY, (current) =>
        current?.filter((reservation) => reservation.id !== id),
      );
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(MINE_KEY, context.previous);
    },
    onSettled: () => invalidateAfterChange(queryClient),
  });
}
