export interface ChargerSummary {
  code: string;
  name: string;
  location: string;
}

// A stored reservation as the repository returns it.
export interface ReservationRecord {
  id: string;
  chargerId: string;
  userId: string;
  planId: string | null;
  startsAt: Date;
  endsAt: Date;
  createdAt: Date;
  charger: ChargerSummary;
}

// How many reservations that have not ended by `now` one user may hold at most.
export interface ActiveQuota {
  maxActive: number;
  now: Date;
}

// A page of the user's reservations, how many there are in all, and every part of the plans on it.
export interface UserReservations {
  records: ReservationRecord[];
  total: number;
  planParts: PlanPart[];
}

export interface NewReservation {
  chargerId: string;
  userId: string;
  startsAt: Date;
  endsAt: Date;
}

export interface ReservationDto {
  id: string;
  chargerId: string;
  charger: ChargerSummary;
  start: string;
  end: string;
  hours: number;
  planId: string | null;
  // Which part of its plan this is, in time order; null outside a plan.
  plan: { part: number; total: number } | null;
  createdAt: string;
}

export interface ReservationPage {
  reservations: ReservationDto[];
  // All the reservations of the user, not only this page.
  total: number;
  limit: number;
  offset: number;
}

// Enough of a reservation to count the parts of its plan.
export interface PlanPart {
  id: string;
  planId: string;
  startsAt: Date;
}

// One occupied slot in the calendar. Other people's entries carry no id or user data.
export interface CalendarEntry {
  id?: string;
  chargerId: string;
  start: string;
  end: string;
  mine: boolean;
}

export type SuggestionKind = 'NEAREST_FREE_SLOT' | 'OTHER_CHARGER';

// Sent with a 409 so the client can offer a free alternative.
export interface Suggestion {
  kind: SuggestionKind;
  chargerId: string;
  charger: ChargerSummary;
  start: string;
  end: string;
}

// The parts of a plan that were reserved together.
export interface ReservationPlanDto {
  planId: string;
  // All the hours of all the parts.
  hours: number;
  reservations: ReservationDto[];
}
