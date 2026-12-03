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

export const CLEAN_SOURCES: readonly Fuel[] = ['biomass', 'nuclear', 'hydro', 'wind', 'solar'];

export const SLOT_MINUTES = 30;
export const FORECAST_DAYS = 3;
export const CARBON_TIMEOUT_MS = 10_000;
