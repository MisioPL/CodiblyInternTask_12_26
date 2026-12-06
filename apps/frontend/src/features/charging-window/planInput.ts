import { z } from 'zod';
import { ApiError } from '../../api/client';
import { zonedToUtc } from '../../lib/timeZone';

// The most parts a charge may be split into (see shared/domain.json).
export const MAX_PARTS = 3;
export const PART_CHOICES = Array.from({ length: MAX_PARTS }, (_, index) => index + 1);

// A date and a time as typed in the fields are a time on the wall clock of the chosen zone.
export function readyByInstant(
  date: string,
  time: string,
  timeZone: string,
): { iso: string | null } | { invalid: true } {
  if (date === '') return { iso: null };
  const [hour, minute] = (time || '00:00').split(':').map(Number);
  const instant = zonedToUtc(date, hour ?? 0, timeZone, minute ?? 0);
  return instant ? { iso: instant.toISOString() } : { invalid: true };
}

// The parts that were taken, as the server reports them (positions in the request, from 0).
export function takenParts(error: unknown): number[] {
  if (!(error instanceof ApiError) || error.code !== 'SLOT_TAKEN') return [];
  const parsed = z.object({ parts: z.array(z.number()) }).safeParse(error.details);
  return parsed.success ? parsed.data.parts : [];
}
