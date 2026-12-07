import type { CleanSource } from '../energy/energy.constants.js';

export interface ChargingWindow {
  start: Date;
  end: Date;
  // Average share of the selected sources over the window, in percent.
  cleanShare: number;
}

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
  // End of the last forecast slot that was searched.
  until: string;
  // False when the forecast has a gap, or stops before the end of its last day, so the search did
  // not cover every slot from its start to there.
  complete: boolean;
}

export interface ChargingWindowResult extends WindowDto {
  hours: number;
  sources: CleanSource[];
  searchRange: SearchRange;
  context: ContextSlot[];
  // Other windows with exactly the same share as this one, earliest first (a few at most).
  ties: WindowDto[];
  comparison: {
    fromNow: WindowDto | null;
    worst: WindowDto;
  };
}

export interface AvailableWindowDto extends WindowDto {
  // Chargers that are free for the whole window.
  chargerIds: string[];
}

export interface IdealWindowDto extends AvailableWindowDto {
  // True when at least one charger is free for the ideal window.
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
