import { CLEAN_FUELS, FUELS } from '../api/schemas';
import type { CleanSource, Fuel } from '../api/types';

export interface SourceMeta {
  color: string;
  clean: boolean;
}

const COLORS: Record<Fuel, string> = {
  wind: '#2f9e44',
  solar: '#94d82d',
  hydro: '#12b886',
  nuclear: '#087f5b',
  biomass: '#69db7c',
  gas: '#868e96',
  coal: '#495057',
  imports: '#a1887f',
  other: '#ced4da',
};

export const FUEL_ORDER: readonly Fuel[] = FUELS;
export const CLEAN_SOURCES: CleanSource[] = [...CLEAN_FUELS];

export const SOURCES = Object.fromEntries(
  FUELS.map((fuel) => [
    fuel,
    { color: COLORS[fuel], clean: (CLEAN_FUELS as readonly Fuel[]).includes(fuel) },
  ]),
) as Record<Fuel, SourceMeta>;

// The length of a charge (see shared/domain.json).
export const MIN_CHARGING_HOURS = 1;
export const MAX_CHARGING_HOURS = 6;
export const DEFAULT_CHARGING_HOURS = 3;
