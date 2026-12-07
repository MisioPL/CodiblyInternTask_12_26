import type { z } from 'zod';
import type {
  FUELS,
  availableWindowSchema,
  calendarSchema,
  chargersSchema,
  chargingPlanSchema,
  chargingWindowSchema,
  energyIntervalsSchema,
  energyMixSchema,
  reservationPlanResultSchema,
  reservationSchema,
  apiErrorSchema,
  sessionSchema,
  suggestionSchema,
} from './schemas';

// What the server sends: the types come from the schemas in schemas.ts.
export type Fuel = (typeof FUELS)[number];
export type EnergyMix = z.infer<typeof energyMixSchema>;
export type DayMix = EnergyMix['days'][number];
export type FuelShare = DayMix['mix'][number];
export type EnergyIntervals = z.infer<typeof energyIntervalsSchema>;
export type Interval = EnergyIntervals['intervals'][number];
export type IntervalFuel = Interval['fuels'][number];

export type ChargingWindowResult = z.infer<typeof chargingWindowSchema>;
export type CleanSource = ChargingWindowResult['sources'][number];
export type WindowDto = ChargingWindowResult['ties'][number];
export type ContextSlot = ChargingWindowResult['context'][number];
export type SearchRange = ChargingWindowResult['searchRange'];

export type Charger = z.infer<typeof chargersSchema>['chargers'][number];
// What a reservation or a suggestion says about its charger.
export type ChargerSummary = Reservation['charger'];
export type Reservation = z.infer<typeof reservationSchema>;
export type CalendarEntry = z.infer<typeof calendarSchema>['reservations'][number];
export type Suggestion = z.infer<typeof suggestionSchema>;

export type AvailableWindowResult = z.infer<typeof availableWindowSchema>;
export type IdealWindowDto = AvailableWindowResult['ideal'];
export type AvailableWindowDto = NonNullable<AvailableWindowResult['bestAvailable']>;
export type FreeFragmentDto = NonNullable<AvailableWindowResult['idealShorter']>;

export type ChargingPlanResult = z.infer<typeof chargingPlanSchema>;
export type PlanVariant = ChargingPlanResult['variants'][number];
export type PlanKind = PlanVariant['kind'];
// One uninterrupted stretch of charging on one charger.
export type PlanPart = PlanVariant['parts'][number];

export type ReservationPlanResult = z.infer<typeof reservationPlanResultSchema>;
export type SessionResponse = z.infer<typeof sessionSchema>;

export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

// What the app sends.
export interface WindowParams {
  hours: number;
  sources: CleanSource[];
}

export interface NewReservation {
  chargerId: string;
  start: string;
  hours: number;
}

// What "book" buttons hand over: a start, a length and, when known, the charger.
export interface BookingRequest {
  start: string;
  hours: number;
  chargerId?: string;
}

export interface PlanParams extends WindowParams {
  // ISO instant, or null for "as late as the forecast allows".
  readyBy: string | null;
  // ISO instant of the earliest start, or null for "from the next full hour".
  from?: string | null;
  // Only the chargers of this city, or null for any.
  city?: string | null;
  maxParts: number;
}

export interface NewReservationPlan {
  parts: NewReservation[];
}
