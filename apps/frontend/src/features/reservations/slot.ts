import type { Suggestion } from '../../api/types';
import { addHours, dateInZone, hourInZone, zonedToUtc } from '../../lib/timeZone';

export type SlotProblem = 'INVALID_HOUR' | 'IN_PAST';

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
