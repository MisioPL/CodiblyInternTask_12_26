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
  comparison: {
    fromNow: WindowDto | null;
    worst: WindowDto;
  };
}

export interface WindowParams {
  hours: number;
  sources: CleanSource[];
}
