import type { CleanSource } from '../energy/energy.constants.js';
import type { SearchRange } from '../windows/windows.types.js';
import type { PlanKind } from './plans.algorithm.js';

// One uninterrupted stretch of charging on one charger.
export interface PlanPartDto {
  start: string;
  end: string;
  hours: number;
  chargerId: string;
  // Average share of the selected sources over this part, in percent.
  cleanShare: number;
}

export interface PlanVariantDto {
  kind: PlanKind;
  // Average share over all the charging hours, in percent.
  cleanShare: number;
  // All parts of a plan are in one city.
  city: string;
  parts: PlanPartDto[];
}

export interface ChargingPlanResult {
  hours: number;
  sources: CleanSource[];
  maxParts: number;
  // The latest moment the charging may end: the requested one, or the end of the forecast.
  readyBy: string;
  // `complete` is false when the requested time is later than the forecast reaches.
  searchRange: SearchRange;
  // Simplest first; each later variant is cleaner than all the earlier ones.
  variants: PlanVariantDto[];
}
