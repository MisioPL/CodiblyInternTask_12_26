import type { CleanSource, Fuel } from '../api/types';

export interface SourceMeta {
  label: string;
  color: string;
  clean: boolean;
}

export const SOURCES: Record<Fuel, SourceMeta> = {
  wind: { label: 'Wiatr', color: '#2f9e44', clean: true },
  solar: { label: 'Słońce', color: '#94d82d', clean: true },
  hydro: { label: 'Woda', color: '#12b886', clean: true },
  nuclear: { label: 'Atom', color: '#087f5b', clean: true },
  biomass: { label: 'Biomasa', color: '#69db7c', clean: true },
  gas: { label: 'Gaz', color: '#868e96', clean: false },
  coal: { label: 'Węgiel', color: '#495057', clean: false },
  imports: { label: 'Import', color: '#a1887f', clean: false },
  other: { label: 'Inne', color: '#ced4da', clean: false },
};

export const FUEL_ORDER: Fuel[] = [
  'wind',
  'solar',
  'hydro',
  'nuclear',
  'biomass',
  'gas',
  'coal',
  'imports',
  'other',
];

export const CLEAN_SOURCES: CleanSource[] = ['wind', 'solar', 'hydro', 'nuclear', 'biomass'];

export const MIN_CHARGING_HOURS = 1;
export const MAX_CHARGING_HOURS = 6;
export const DEFAULT_CHARGING_HOURS = 3;
