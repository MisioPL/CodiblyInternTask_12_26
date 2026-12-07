import { z } from 'zod';
import { ApiError } from '../../api/client';
import { DAY_MS } from '../../lib/time';
import { zonedToUtc } from '../../lib/timeZone';
import { MAX_RESERVATION_AHEAD_DAYS } from '../reservations/slot';

// The most parts a charge may be split into (see shared/domain.json).
export const MAX_PARTS = 3;
export const PART_CHOICES = Array.from({ length: MAX_PARTS }, (_, index) => index + 1);

export type ReadyByProblem = 'INVALID_HOUR' | 'IN_PAST' | 'TOO_FAR';

// A date and a time as typed in the fields are a time on the wall clock of the chosen zone. Like a
// reservation, the deadline has to be in the future and at most MAX_RESERVATION_AHEAD_DAYS ahead.
export function readyByInstant(
  date: string,
  time: string,
  timeZone: string,
  now: Date,
): { iso: string | null } | { problem: ReadyByProblem } {
  if (date === '') return { iso: null };
  const [hour, minute] = (time || '00:00').split(':').map(Number);
  const instant = zonedToUtc(date, hour ?? 0, timeZone, minute ?? 0);
  if (!instant) return { problem: 'INVALID_HOUR' };
  if (instant.getTime() <= now.getTime()) return { problem: 'IN_PAST' };
  if (instant.getTime() > now.getTime() + MAX_RESERVATION_AHEAD_DAYS * DAY_MS) return { problem: 'TOO_FAR' };
  return { iso: instant.toISOString() };
}

export const MAX_STAY_HOURS = 72;

export interface PlanRange {
  from: string | null;
  readyBy: string | null;
}

// A stay: the car is plugged in at the start and has to be ready after the given number of hours.
// Like a reservation, the start has to be in the future and at most MAX_RESERVATION_AHEAD_DAYS ahead.
export function stayRange(
  date: string,
  time: string,
  hours: number,
  timeZone: string,
  now: Date,
): PlanRange | { problem: ReadyByProblem } {
  if (date === '') return { from: null, readyBy: null };
  const [hour, minute] = (time || '00:00').split(':').map(Number);
  const start = zonedToUtc(date, hour ?? 0, timeZone, minute ?? 0);
  if (!start) return { problem: 'INVALID_HOUR' };
  if (start.getTime() < now.getTime()) return { problem: 'IN_PAST' };
  if (start.getTime() > now.getTime() + MAX_RESERVATION_AHEAD_DAYS * DAY_MS) return { problem: 'TOO_FAR' };
  return { from: start.toISOString(), readyBy: new Date(start.getTime() + hours * 3_600_000).toISOString() };
}

// The parts that were taken, as the server reports them (positions in the request, from 0).
export function takenParts(error: unknown): number[] {
  if (!(error instanceof ApiError) || error.code !== 'SLOT_TAKEN') return [];
  const parsed = z.object({ parts: z.array(z.number()) }).safeParse(error.details);
  return parsed.success ? parsed.data.parts : [];
}
