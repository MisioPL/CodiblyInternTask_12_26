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
  // False when tomorrow or the day after tomorrow has fewer slots than a full day.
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
