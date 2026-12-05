import { HOUR_MS } from '../../shared/time.js';
import { START_STEP_MS } from './reservations.constants.js';

export interface BusyInterval {
  startsAt: Date;
  endsAt: Date;
}

// How far from the requested start we look for a free slot of the same charger.
export const SUGGESTION_HORIZON_HOURS = 48;

const overlaps = (busy: BusyInterval[], start: number, end: number): boolean =>
  busy.some((item) => item.startsAt.getTime() < end && item.endsAt.getTime() > start);

// The free slot of the same length (starting on a full or half hour, in the future) that is closest
// to the requested start. At the same distance the earlier one wins. A start after
// `latestStart` is never suggested. Returns null when there is none within the horizon.
export function findNearestFreeStart(
  busy: BusyInterval[],
  requestedStart: Date,
  hours: number,
  now: Date,
  horizonHours = SUGGESTION_HORIZON_HOURS,
  latestStart?: Date,
): Date | null {
  const length = hours * HOUR_MS;
  const isFree = (start: number) =>
    start > now.getTime() &&
    (latestStart === undefined || start <= latestStart.getTime()) &&
    !overlaps(busy, start, start + length);

  const steps = Math.floor((horizonHours * HOUR_MS) / START_STEP_MS);
  for (let offset = 1; offset <= steps; offset += 1) {
    const earlier = requestedStart.getTime() - offset * START_STEP_MS;
    if (isFree(earlier)) return new Date(earlier);
    const later = requestedStart.getTime() + offset * START_STEP_MS;
    if (isFree(later)) return new Date(later);
  }
  return null;
}
