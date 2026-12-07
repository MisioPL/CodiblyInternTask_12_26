import { formatTime } from '../../lib/format';
import { DAY_MS, HOUR_MS } from '../../lib/time';
import { minuteOfDayInZone, zonedToUtc } from '../../lib/timeZone';

export interface DayRange {
  from: Date;
  to: Date;
}

// Moves a calendar date (YYYY-MM-DD) by whole days; no time zone is involved.
export function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

// The first instant of a calendar day in a zone. Where midnight does not exist (clocks that
// skip it), the first hour that does.
function startOfDay(date: string, timeZone: string): Date | null {
  for (const hour of [0, 1, 2]) {
    const instant = zonedToUtc(date, hour, timeZone);
    if (instant) return instant;
  }
  return null;
}

// [from, to) of the calendar day in the zone: 23 or 25 hours long when the clocks change.
export function dayRange(date: string, timeZone: string): DayRange | null {
  const from = startOfDay(date, timeZone);
  const to = startOfDay(shiftDate(date, 1), timeZone);
  return from && to ? { from, to } : null;
}

// How much time a chart centred on a reservation covers, half of it before the middle and half after.
export const CENTERED_SPAN_HOURS = 24;

// The time around a middle instant: the middle is the centre of the chart, with the same time
// before it as after it.
export function centeredRange(center: Date | number, spanHours = CENTERED_SPAN_HOURS): DayRange {
  const middle = typeof center === 'number' ? center : center.getTime();
  const half = (spanHours * HOUR_MS) / 2;
  return { from: new Date(middle - half), to: new Date(middle + half) };
}

export interface Placement {
  // Percentages of the width of the day.
  left: number;
  width: number;
}

// Where a reservation sits on the day, cut at the day's edges; null when it is not on that day.
export function placement(start: string, end: string, { from, to }: DayRange): Placement | null {
  const total = to.getTime() - from.getTime();
  const begin = Math.max(Date.parse(start), from.getTime());
  const finish = Math.min(Date.parse(end), to.getTime());
  if (finish <= begin) return null;
  return {
    left: ((begin - from.getTime()) / total) * 100,
    width: ((finish - begin) / total) * 100,
  };
}

export interface Tick {
  left: number;
  label: string;
}

// A label every `step` hours counted from the start of the day, as the wall clock shows them.
export function hourTicks(range: DayRange, timeZone: string, step = 3): Tick[] {
  const total = range.to.getTime() - range.from.getTime();
  const ticks: Tick[] = [];
  for (let offset = 0; offset * HOUR_MS < total; offset += step) {
    const instant = range.from.getTime() + offset * HOUR_MS;
    ticks.push({
      left: ((instant - range.from.getTime()) / total) * 100,
      label: formatTime(instant, timeZone),
    });
  }
  return ticks;
}

const HALF_HOUR_MS = HOUR_MS / 2;

// A label at every full `step` hours of the wall clock (00:00, 03:00, ...) that falls inside the
// range. For a range that does not start at midnight the first label is not at its left edge.
export function alignedTicks(range: DayRange, timeZone: string, step = 3): Tick[] {
  const total = range.to.getTime() - range.from.getTime();
  const ticks: Tick[] = [];
  const first = Math.ceil(range.from.getTime() / HALF_HOUR_MS) * HALF_HOUR_MS;
  for (let instant = first; instant < range.to.getTime(); instant += HALF_HOUR_MS) {
    if (minuteOfDayInZone(instant, timeZone) % (step * 60) !== 0) continue;
    ticks.push({
      left: ((instant - range.from.getTime()) / total) * 100,
      label: formatTime(instant, timeZone),
    });
  }
  return ticks;
}

// Position of "now" on the day, or null when it is not within it.
export function nowMarker(now: Date, { from, to }: DayRange): number | null {
  if (now < from || now >= to) return null;
  return ((now.getTime() - from.getTime()) / (to.getTime() - from.getTime())) * 100;
}

export interface Span {
  start: string;
  end: string;
}

// The parts of `draft` that lie inside taken time: where a reservation would overlap another.
export function clashes(draft: Span, taken: readonly Span[]): Span[] {
  const result: Span[] = [];
  for (const entry of taken) {
    const start = Math.max(Date.parse(draft.start), Date.parse(entry.start));
    const end = Math.min(Date.parse(draft.end), Date.parse(entry.end));
    if (end > start) result.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString() });
  }
  return result;
}
