export type Fuel =
  | 'biomass'
  | 'nuclear'
  | 'hydro'
  | 'wind'
  | 'solar'
  | 'gas'
  | 'coal'
  | 'imports'
  | 'other';

export interface FuelShare {
  fuel: Fuel;
  perc: number;
}

export interface DayMix {
  date: string;
  mix: FuelShare[];
  cleanShare: number | null;
  slots: number;
  expectedSlots: number;
  complete: boolean;
}

export interface EnergyMix {
  days: DayMix[];
  cleanestDate: string | null;
}

export interface IntervalFuel {
  fuel: Fuel;
  perc: number;
  shareOfClean?: number | null;
}

export interface Interval {
  from: string;
  to: string;
  date: string;
  cleanShare: number;
  fuels: IntervalFuel[];
}

export interface EnergyIntervals {
  dates: string[];
  intervals: Interval[];
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export type CleanSource = 'biomass' | 'nuclear' | 'hydro' | 'wind' | 'solar';

export interface WindowDto {
  start: string;
  end: string;
  cleanShare: number;
}

export interface ContextSlot {
  from: string;
  cleanShare: number;
}

export interface SearchRange {
  until: string;
  complete: boolean;
}

export interface ChargingWindowResult extends WindowDto {
  hours: number;
  sources: CleanSource[];
  searchRange: SearchRange;
  context: ContextSlot[];
  // Other windows with exactly the same share, earliest first.
  ties: WindowDto[];
  comparison: {
    fromNow: WindowDto | null;
    worst: WindowDto;
  };
}

export interface WindowParams {
  hours: number;
  sources: CleanSource[];
}

// What a reservation or a suggestion says about its charger.
export interface ChargerSummary {
  code: string;
  name: string;
  location: string;
}

export interface Charger extends ChargerSummary {
  id: string;
  city: string;
}

export interface Reservation {
  id: string;
  chargerId: string;
  charger: ChargerSummary;
  start: string;
  end: string;
  hours: number;
  planId: string | null;
  createdAt: string;
}

export interface CalendarEntry {
  id?: string;
  chargerId: string;
  start: string;
  end: string;
  mine: boolean;
}

export interface Suggestion {
  kind: 'NEAREST_FREE_SLOT' | 'OTHER_CHARGER';
  chargerId: string;
  charger: ChargerSummary;
  start: string;
  end: string;
}

export interface NewReservation {
  chargerId: string;
  start: string;
  hours: number;
}

export interface AvailableWindowDto extends WindowDto {
  // Chargers that are free for the whole window.
  chargerIds: string[];
}

export interface IdealWindowDto extends AvailableWindowDto {
  available: boolean;
}

export interface FreeFragmentDto extends AvailableWindowDto {
  hours: number;
}

export interface AvailableWindowResult {
  hours: number;
  sources: CleanSource[];
  searchRange: SearchRange;
  ideal: IdealWindowDto;
  bestAvailable: AvailableWindowDto | null;
  idealShorter: FreeFragmentDto | null;
}

// What "book" buttons hand over: a start, a length and, when known, the charger.
export interface BookingRequest {
  start: string;
  hours: number;
  chargerId?: string;
}

export type PlanKind = 'CONTINUOUS' | 'WITH_BREAKS' | 'WITH_CHARGER_CHANGE';

// One uninterrupted stretch of charging on one charger.
export interface PlanPart {
  start: string;
  end: string;
  hours: number;
  chargerId: string;
  cleanShare: number;
}

export interface PlanVariant {
  kind: PlanKind;
  cleanShare: number;
  city: string;
  parts: PlanPart[];
}

export interface ChargingPlanResult {
  hours: number;
  sources: CleanSource[];
  maxParts: number;
  readyBy: string;
  searchRange: SearchRange;
  // Simplest first; each later variant is cleaner than all the earlier ones.
  variants: PlanVariant[];
}

export interface PlanParams extends WindowParams {
  // ISO instant, or null for "as late as the forecast allows".
  readyBy: string | null;
  maxParts: number;
}

export interface NewReservationPlan {
  parts: NewReservation[];
}

export interface ReservationPlanResult {
  planId: string;
  hours: number;
  reservations: Reservation[];
}
