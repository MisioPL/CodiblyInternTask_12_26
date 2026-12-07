import { CLEAN_SOURCES, SLOT_MS, SLOTS_PER_HOUR, type Fuel } from '../energy/energy.constants.js';
import { HOUR_MS, ukDateOf, type UkDate } from '../../shared/time.js';
import { countSlotsInDay } from '../energy/energy.helpers.js';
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

// The slots a window is searched in: tomorrow and the day after tomorrow (UK dates). Today's
// slots are only used for the "start now" comparison and the chart context. A plan (see
// PlansService) searches the same forecast and ends at the same moment, but starts at the next
// full hour, because the driver gives it a deadline and wants to begin soon.
export function searchSlotsOf({ dates, slots }: Pick<Forecast, 'dates' | 'slots'>): {
  dates: UkDate[];
  slots: Slot[];
} {
  const searchDates = dates.slice(1);
  return { dates: searchDates, slots: slots.filter((slot) => searchDates.includes(ukDateOf(slot.from))) };
}

export function describeSearchRange(dates: UkDate[], slots: Slot[]): SearchRange {
  const lastSlot = slots.at(-1);
  const complete = dates.every(
    (date) => slots.filter((slot) => ukDateOf(slot.from) === date).length === countSlotsInDay(date),
  );
  return {
    until: new Date((lastSlot?.from.getTime() ?? 0) + SLOT_MS).toISOString(),
    complete,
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
