import { z } from 'zod';
import { suggestionSchema } from '../../api/schemas';
import type { Suggestion } from '../../api/types';
import { DAY_MS, HOUR_MS } from '../../lib/time';
import { addHours, dateInZone, minuteOfDayInZone, zonedToUtc } from '../../lib/timeZone';

export type SlotProblem = 'INVALID_HOUR' | 'IN_PAST' | 'TOO_FAR';

// A reservation starts on the full or the half hour (minutes).
export const START_STEP_MINUTES = 30;

// The times a reservation may start at, as minutes since midnight: every 30 minutes.
export const START_TIMES = Array.from(
  { length: (24 * 60) / START_STEP_MINUTES },
  (_, index) => index * START_STEP_MINUTES,
);

// "07:30" for 450.
export const formatMinutes = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// Mirrors the backend limit on how far ahead a reservation may start (see shared/domain.json).
export const MAX_RESERVATION_AHEAD_DAYS = 31;

export interface Slot {
  start: Date;
  end: Date;
}

// Turns what the user typed (a day and a time on the wall clock of `timeZone`, as minutes since
// midnight) into an instant range, or says what is wrong with it.
export function resolveSlot(
  date: string,
  minutes: number,
  hours: number,
  timeZone: string,
  now: Date,
): { slot: Slot } | { problem: SlotProblem } {
  const start = zonedToUtc(date, Math.floor(minutes / 60), timeZone, minutes % 60);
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
    minutes: minuteOfDayInZone(suggestion.start, timeZone),
  };
}

export function readSuggestions(details: unknown): Suggestion[] {
  const parsed = z.object({ suggestions: z.array(suggestionSchema) }).safeParse(details);
  return parsed.success ? parsed.data.suggestions : [];
}

// A day to show in the occupancy views; a new `id` makes them go there again.
export interface DayJump {
  id: number;
  date: string;
  // The middle of the window (an ISO instant): the charts are centred on it.
  center: string;
}

// What "book this window" puts into the reservation form.
export interface Prefill extends DayJump {
  // `id` changes with every click, so the form can tell a new request from a re-render.
  // Start as minutes since midnight on the wall clock of the zone.
  minutes: number;
  hours: number;
  chargerId?: string;
}

// The best window starts on a slot boundary (full or half hour), which is exactly what a
// reservation can start on, so it is booked as it is.
export function prefillFromWindow(
  window: { start: string },
  hours: number,
  timeZone: string,
  id: number,
  chargerId?: string,
): Prefill {
  return {
    id,
    center: new Date(Date.parse(window.start) + (hours * HOUR_MS) / 2).toISOString(),
    date: dateInZone(window.start, timeZone),
    minutes: minuteOfDayInZone(window.start, timeZone),
    hours,
    ...(chargerId && { chargerId }),
  };
}

// True when the reservation reaches past the last moment the forecast covers. Without a
// forecast to compare with, nothing is flagged.
export function exceedsForecast(slotEnd: Date, forecastEnd: Date | null | undefined): boolean {
  return forecastEnd != null && slotEnd.getTime() > forecastEnd.getTime();
}
