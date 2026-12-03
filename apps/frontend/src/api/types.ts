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

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}
