import {
  CLEAN_SOURCES,
  SLOT_MINUTES,
  SLOTS_PER_HOUR,
  type Fuel,
} from '../energy/energy.constants.js';
import { ukDateOf, type UkDate } from '../../shared/time.js';
import { countSlotsInDay } from '../energy/energy.helpers.js';
import type { Forecast } from '../energy/energy.service.js';
import type { Slot } from '../energy/energy.types.js';
import { CONTEXT_HOURS } from './windows.constants.js';
import type { ChargingWindow, ContextSlot, SearchRange } from './windows.types.js';

const MINUTE_MS = 60_000;
export const SLOT_MS = SLOT_MINUTES * MINUTE_MS;

// Percentages have one decimal place, so scoring in tenths keeps the sums exact
// and makes ties between windows compare reliably.
const TENTHS = 10;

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
  const sorted = [...slots].sort((a, b) => a.from.getTime() - b.from.getTime());
  const bestTotal = sorted
    .filter((slot) => slot.from.getTime() >= best.start.getTime() && slot.from.getTime() < best.end.getTime())
    .reduce((sum, slot) => sum + scoreInTenths(slot, sources), 0);
  const ties: ChargingWindow[] = [];

  let runStart = 0;
  let total = 0;
  for (let index = 0; index < sorted.length && ties.length < limit; index++) {
    const previous = sorted[index - 1];
    const current = sorted[index] as Slot;
    if (previous && current.from.getTime() - previous.from.getTime() !== SLOT_MS) {
      runStart = index;
      total = 0;
    }
    total += scoreInTenths(current, sources);
    if (index - runStart + 1 > length) total -= scoreInTenths(sorted[index - length] as Slot, sources);

    if (index - runStart + 1 >= length && total === bestTotal) {
      const start = (sorted[index - length + 1] as Slot).from;
      if (start.getTime() !== best.start.getTime()) ties.push(toWindow(start, length, total));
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
  const margin = CONTEXT_HOURS * 60 * MINUTE_MS;
  const from = window.start.getTime() - margin;
  const to = window.end.getTime() + margin;

  return slots
    .filter((slot) => slot.from.getTime() >= from && slot.from.getTime() < to)
    .sort((a, b) => a.from.getTime() - b.from.getTime())
    .map((slot) => ({
      from: slot.from.toISOString(),
      cleanShare: round(scoreInTenths(slot, sources) / TENTHS),
    }));
}

// The slots a window is searched in: tomorrow and the day after tomorrow (UK dates). Today's
// slots are only used for the "start now" comparison and the chart context.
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
  return round(totalInTenths / (TENTHS * slots));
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
  const sorted = [...slots].sort((a, b) => a.from.getTime() - b.from.getTime());
  const scores = sorted.map((slot) => scoreInTenths(slot, sources));

  let best: { first: number; total: number } | null = null;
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
    if (index - runStart + 1 > length) {
      total -= scores[index - length] as number;
    }

    if (index - runStart + 1 >= length && (best === null || isBetter(total, best.total))) {
      best = { first: index - length + 1, total };
    }
  }

  if (best === null) return null;
  return toWindow((sorted[best.first] as Slot).from, length, best.total);
}

function toWindow(start: Date, length: number, totalInTenths: number): ChargingWindow {
  return {
    start,
    end: new Date(start.getTime() + length * SLOT_MS),
    cleanShare: round(totalInTenths / (TENTHS * length)),
  };
}

export function scoreInTenths(slot: Slot, sources: readonly Fuel[]): number {
  return sources.reduce((sum, fuel) => sum + Math.round(slot.fuels[fuel] * TENTHS), 0);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
