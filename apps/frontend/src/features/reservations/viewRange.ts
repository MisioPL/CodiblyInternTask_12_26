import { dateInZone } from '../../lib/timeZone';
import { shiftDate } from './gantt';
import { MAX_RESERVATION_AHEAD_DAYS } from './slot';

// The first day the occupancy views go back to: nothing was booked before the app went live.
export const EARLIEST_VIEW_DATE = '2026-11-30';

export interface ViewLimits {
  // Calendar dates (YYYY-MM-DD) in the zone in use, both included.
  min: string;
  max: string;
}

// From the first day of the app to the last day a reservation can start on.
export function viewLimits(now: Date, timeZone: string): ViewLimits {
  const today = dateInZone(now, timeZone);
  return {
    min: EARLIEST_VIEW_DATE,
    max: shiftDate(today, MAX_RESERVATION_AHEAD_DAYS),
  };
}

export function clampDate(date: string, { min, max }: ViewLimits): string {
  if (date < min) return min;
  if (date > max) return max;
  return date;
}

// A day that has already ended in the zone in use.
export function isPastDay(date: string, now: Date, timeZone: string): boolean {
  return date < dateInZone(now, timeZone);
}

export interface CalendarValidRange {
  start: string;
  // FullCalendar takes the end as the first day that is NOT allowed.
  end: string;
}

const validRanges = new Map<string, CalendarValidRange>();

// The same object for the same limits: FullCalendar starts over whenever it is handed a new one.
export function validRangeFor({ min, max }: ViewLimits): CalendarValidRange {
  const key = `${min}|${max}`;
  let range = validRanges.get(key);
  if (!range) {
    range = { start: min, end: shiftDate(max, 1) };
    validRanges.set(key, range);
  }
  return range;
}
