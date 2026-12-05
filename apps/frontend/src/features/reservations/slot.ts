import type { Suggestion } from '../../api/types';
import { addHours, dateInZone, hourInZone, zonedToUtc } from '../../lib/timeZone';

export type SlotProblem = 'INVALID_HOUR' | 'IN_PAST' | 'TOO_FAR';

// Mirrors the backend limit on how far ahead a reservation may start.
export const MAX_RESERVATION_AHEAD_DAYS = 31;
const DAY_MS = 24 * 60 * 60_000;

export interface Slot {
  start: Date;
  end: Date;
}

// Turns what the user typed (a day and a full hour on the wall clock of `timeZone`) into an
// instant range, or says what is wrong with it.
export function resolveSlot(
  date: string,
  hour: number,
  hours: number,
  timeZone: string,
  now: Date,
): { slot: Slot } | { problem: SlotProblem } {
  const start = zonedToUtc(date, hour, timeZone);
  if (!start) return { problem: 'INVALID_HOUR' };
  if (start.getTime() <= now.getTime()) return { problem: 'IN_PAST' };
  if (start.getTime() > now.getTime() + MAX_RESERVATION_AHEAD_DAYS * DAY_MS) {
    return { problem: 'TOO_FAR' };
  }
  return { slot: { start, end: addHours(start, hours) } };
}

// The form fields a suggestion would fill in.
export function suggestionToFields(suggestion: Suggestion, timeZone: string) {
  return {
    chargerId: suggestion.chargerId,
    date: dateInZone(suggestion.start, timeZone),
    hour: hourInZone(suggestion.start, timeZone),
  };
}

export function readSuggestions(details: unknown): Suggestion[] {
  if (typeof details !== 'object' || details === null) return [];
  const suggestions = (details as { suggestions?: unknown }).suggestions;
  return Array.isArray(suggestions) ? (suggestions as Suggestion[]) : [];
}

// What "book this window" puts into the reservation form.
export interface Prefill {
  // Changes with every click, so the form can tell a new request from a re-render.
  id: number;
  date: string;
  hour: number;
  hours: number;
  // True when the window started at :30 and the start was moved to the next full hour.
  rounded: boolean;
}

const HOUR_MS = 60 * 60_000;

// Reservations start on full hours but the best window can start on a half hour. In that case
// the start moves to the next full hour (never earlier, so it cannot slip into the past).
export function prefillFromWindow(
  window: { start: string },
  hours: number,
  timeZone: string,
  id: number,
): Prefill {
  const startMs = new Date(window.start).getTime();
  const roundedMs = Math.ceil(startMs / HOUR_MS) * HOUR_MS;
  return {
    id,
    date: dateInZone(roundedMs, timeZone),
    hour: hourInZone(roundedMs, timeZone),
    hours,
    rounded: roundedMs !== startMs,
  };
}

// True when the reservation reaches past the last moment the forecast covers. Without a
// forecast to compare with, nothing is flagged.
export function exceedsForecast(slotEnd: Date, forecastEnd: Date | null | undefined): boolean {
  return forecastEnd != null && slotEnd.getTime() > forecastEnd.getTime();
}
