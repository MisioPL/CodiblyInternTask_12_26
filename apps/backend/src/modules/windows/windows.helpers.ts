import { CLEAN_SOURCES, SLOT_MS, SLOTS_PER_HOUR, type Fuel } from '../energy/energy.constants.js';
import { HOUR_MS, addUkDays, ukDayStart, type UkDate } from '../../shared/time.js';
import { TENTHS, roundToHundredths, scoreInTenths } from '../energy/energy.scoring.js';
import type { Forecast } from '../energy/energy.service.js';
import type { Slot } from '../energy/energy.types.js';
import { CONTEXT_HOURS } from './windows.constants.js';
import type { ChargingWindow, ContextSlot, SearchRange } from './windows.types.js';

type Comparator = (candidate: number, current: number) => boolean;

export function findBestWindow(
  slots: Slot[],
  hours: number,
  sources: readonly Fuel[] = CLEAN_SOURCES,
): ChargingWindow | null {
  return findExtremeWindow(slots, hours, sources, (candidate, current) => candidate > current);
}

// Every other window that scores exactly as high as `best` (same sum in tenths), earliest first,
// at most `limit` of them. Windows are compared by start, so neighbours of a flat stretch count too.
export function findTiedWindows(
  slots: Slot[],
  hours: number,
  sources: readonly Fuel[],
  best: ChargingWindow,
  limit: number,
): ChargingWindow[] {
  const length = hours * SLOTS_PER_HOUR;
  const sorted = sortedByTime(slots);
  const bestTotal = sorted
    .filter((slot) => slot.from.getTime() >= best.start.getTime() && slot.from.getTime() < best.end.getTime())
    .reduce((sum, slot) => sum + scoreInTenths(slot, sources), 0);
  const ties: ChargingWindow[] = [];

  for (const { first, total } of scanWindows(sorted, sources, length)) {
    if (ties.length >= limit) break;
    const start = (sorted[first] as Slot).from;
    if (total === bestTotal && start.getTime() !== best.start.getTime()) {
      ties.push(toWindow(start, length, total));
    }
  }
  return ties;
}

export function findWorstWindow(
  slots: Slot[],
  hours: number,
  sources: readonly Fuel[] = CLEAN_SOURCES,
): ChargingWindow | null {
  return findExtremeWindow(slots, hours, sources, (candidate, current) => candidate < current);
}

// Window that begins exactly at `start`; null when any of its slots is missing.
export function windowStartingAt(
  slots: Slot[],
  start: Date,
  hours: number,
  sources: readonly Fuel[] = CLEAN_SOURCES,
): ChargingWindow | null {
  const length = hours * SLOTS_PER_HOUR;
  const byTime = new Map(slots.map((slot) => [slot.from.getTime(), slot]));

  let total = 0;
  for (let index = 0; index < length; index++) {
    const slot = byTime.get(start.getTime() + index * SLOT_MS);
    if (!slot) return null;
    total += scoreInTenths(slot, sources);
  }
  return toWindow(start, length, total);
}

export function contextAround(
  slots: Slot[],
  window: ChargingWindow,
  sources: readonly Fuel[] = CLEAN_SOURCES,
): ContextSlot[] {
  const margin = CONTEXT_HOURS * HOUR_MS;
  const from = window.start.getTime() - margin;
  const to = window.end.getTime() + margin;

  return slots
    .filter((slot) => slot.from.getTime() >= from && slot.from.getTime() < to)
    .sort((a, b) => a.from.getTime() - b.from.getTime())
    .map((slot) => ({
      from: slot.from.toISOString(),
      cleanShare: roundToHundredths(scoreInTenths(slot, sources) / TENTHS),
    }));
}

// Where every search for charging time begins: the next full half hour, or now when it is one.
// The best window, the "start now" comparison, the search with free chargers and the plans (see
// PlansService) all use this one instant, and all search from it to the end of the forecast, today
// included. Nothing is cut off by date. The step stays 30 minutes, like the slots and the starts of
// reservations. Depends on the time, so whatever is computed from it must not outlive it.
export function searchStartOf(now: Date): Date {
  return ceilToSlot(now);
}

// The slots a window may lie in: those that start at `start` or later, to the end of the forecast.
export function searchSlotsOf({ slots }: Pick<Forecast, 'slots'>, start: Date): Slot[] {
  return slots.filter((slot) => slot.from.getTime() >= start.getTime());
}

// Where the search ends and whether it covered everything it could have: every slot from `start`
// to the end of the last day of the forecast. A gap in the data, or a forecast that stops before the
// end of its last day, makes it incomplete. (A day that has begun is no reason: the range starts
// in the middle of it.)
export function describeSearchRange(dates: UkDate[], slots: Slot[], start: Date): SearchRange {
  const lastSlot = slots.at(-1);
  const lastDate = dates.at(-1);
  const forecastEnd = lastDate ? ukDayStart(addUkDays(lastDate, 1)).getTime() : start.getTime();
  const expected = Math.max(0, Math.round((forecastEnd - start.getTime()) / SLOT_MS));
  return {
    until: new Date((lastSlot?.from.getTime() ?? 0) + SLOT_MS).toISOString(),
    complete: slots.length === expected,
  };
}

// Average share over `slots` slots whose scores add up to `totalInTenths`.
export function averageShare(totalInTenths: number, slots: number): number {
  return roundToHundredths(totalInTenths / (TENTHS * slots));
}

export function ceilToSlot(instant: Date): Date {
  return new Date(Math.ceil(instant.getTime() / SLOT_MS) * SLOT_MS);
}

function findExtremeWindow(
  slots: Slot[],
  hours: number,
  sources: readonly Fuel[],
  isBetter: Comparator,
): ChargingWindow | null {
  const length = hours * SLOTS_PER_HOUR;
  const sorted = sortedByTime(slots);

  let best: { first: number; total: number } | null = null;
  for (const window of scanWindows(sorted, sources, length)) {
    if (best === null || isBetter(window.total, best.total)) best = window;
  }

  if (best === null) return null;
  return toWindow((sorted[best.first] as Slot).from, length, best.total);
}

const sortedByTime = (slots: readonly Slot[]): Slot[] =>
  [...slots].sort((a, b) => a.from.getTime() - b.from.getTime());

// Every window of `length` consecutive slots (no gap inside), earliest first: the index of its
// first slot in `sorted` and the sum of its scores in tenths. One pass with a rolling sum.
function* scanWindows(
  sorted: readonly Slot[],
  sources: readonly Fuel[],
  length: number,
): Generator<{ first: number; total: number }> {
  const scores = sorted.map((slot) => scoreInTenths(slot, sources));
  let runStart = 0;
  let total = 0;

  for (let index = 0; index < sorted.length; index++) {
    const previous = sorted[index - 1];
    const current = sorted[index] as Slot;
    if (previous && current.from.getTime() - previous.from.getTime() !== SLOT_MS) {
      runStart = index;
      total = 0;
    }

    total += scores[index] as number;
    if (index - runStart + 1 > length) total -= scores[index - length] as number;

    if (index - runStart + 1 >= length) yield { first: index - length + 1, total };
  }
}

function toWindow(start: Date, length: number, totalInTenths: number): ChargingWindow {
  return {
    start,
    end: new Date(start.getTime() + length * SLOT_MS),
    cleanShare: roundToHundredths(totalInTenths / (TENTHS * length)),
  };
}
