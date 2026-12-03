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

export interface IntervalFuel {
  fuel: Fuel;
  // Share of the whole mix, in percent.
  perc: number;
  // Share of the clean energy only. Present for clean sources (null when no clean
  // energy was produced in the interval) and omitted for non-clean ones.
  shareOfClean?: number | null;
}

export interface Interval {
  from: string;
  to: string;
  date: UkDate;
  cleanShare: number;
  fuels: IntervalFuel[];
}

export interface EnergyIntervals {
  dates: UkDate[];
  intervals: Interval[];
}
