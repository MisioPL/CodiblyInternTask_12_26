import { useState } from 'react';
import { useCreateReservationPlan } from '../../api/reservations';
import type { BookingRequest, PlanVariant } from '../../api/types';

// Booking a plan variant. A plan of one block is an ordinary reservation and goes to the booking
// form; a plan of several parts is booked here, once the user has said yes to it.
export function usePlanBooking(onBook?: (booking: BookingRequest) => void) {
  const book = useCreateReservationPlan();
  const [asking, setAsking] = useState<PlanVariant | null>(null);

  return {
    book,
    asking,
    cancelAsking: () => setAsking(null),
    reserve: (variant: PlanVariant) => {
      book.reset();
      const [first] = variant.parts;
      if (variant.parts.length === 1 && first) {
        onBook?.({ start: first.start, hours: first.hours, chargerId: first.chargerId });
        return;
      }
      setAsking(variant);
    },
    bookAsked: () => {
      if (!asking) return;
      book.mutate({
        parts: asking.parts.map(({ chargerId, start, hours }) => ({ chargerId, start, hours })),
      });
      setAsking(null);
    },
  };
}
