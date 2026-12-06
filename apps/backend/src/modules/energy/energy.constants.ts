import { MINUTE_MS } from '../../shared/time.js';

export const FUELS = [
  'biomass',
  'nuclear',
  'hydro',
  'wind',
  'solar',
  'gas',
  'coal',
  'imports',
  'other',
] as const;

export type Fuel = (typeof FUELS)[number];

export const CLEAN_SOURCES = [
  'biomass',
  'nuclear',
  'hydro',
  'wind',
  'solar',
] as const satisfies readonly Fuel[];

export type CleanSource = (typeof CLEAN_SOURCES)[number];

export const SLOT_MINUTES = 30;
export const SLOTS_PER_HOUR = 60 / SLOT_MINUTES;
export const SLOT_MS = SLOT_MINUTES * MINUTE_MS;
export const FORECAST_DAYS = 3;
export const CARBON_TIMEOUT_MS = 10_000;
