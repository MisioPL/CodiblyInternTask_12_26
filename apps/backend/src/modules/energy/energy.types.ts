import type { UkDate } from '../../shared/time.js';
import type { Fuel } from './energy.constants.js';

export interface Slot {
  from: Date;
  fuels: Record<Fuel, number>;
}

export interface FuelShare {
  fuel: Fuel;
  perc: number;
}

export interface DayMix {
  date: UkDate;
  mix: FuelShare[];
  cleanShare: number | null;
  slots: number;
  expectedSlots: number;
  complete: boolean;
}

export interface EnergyMix {
  days: DayMix[];
  cleanestDate: UkDate | null;
}
