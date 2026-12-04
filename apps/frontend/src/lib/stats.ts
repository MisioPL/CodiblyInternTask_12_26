import type { Fuel, Interval } from '../api/types';
import { SLOT_MS, insertGaps } from './chart';

const SIX_HOURS_MS = 6 * 60 * 60_000;

export interface SourcePoint {
  t: number;
  perc: number | null;
  shareOfClean: number | null;
}

export function toSourcePoints(intervals: Interval[], fuel: Fuel): SourcePoint[] {
  const points = intervals.map((interval): SourcePoint => {
    const entry = interval.fuels.find((item) => item.fuel === fuel);
    return {
      t: new Date(interval.from).getTime(),
      perc: entry?.perc ?? null,
      shareOfClean: entry?.shareOfClean ?? null,
    };
  });
  return insertGaps(points, (t) => ({ t, perc: null, shareOfClean: null }));
}

export interface DayStart {
  date: string;
  t: number;
}

// First available slot of every calendar day, used for the separators between days.
export function dayStarts(intervals: Interval[]): DayStart[] {
  const starts: DayStart[] = [];
  for (const interval of intervals) {
    if (starts.at(-1)?.date !== interval.date) {
      starts.push({ date: interval.date, t: new Date(interval.from).getTime() });
    }
  }
  return starts;
}

// Ticks every 6 hours counted from the start of each day.
export function axisTicks(starts: DayStart[], endMs: number): number[] {
  const ticks: number[] = [];
  for (const { t } of starts) {
    for (let tick = t; tick < t + 4 * SIX_HOURS_MS && tick < endMs; tick += SIX_HOURS_MS) {
      ticks.push(tick);
    }
  }
  return ticks;
}

export function domainEnd(points: SourcePoint[]): number {
  return (points.at(-1)?.t ?? 0) + SLOT_MS;
}

export interface Extreme {
  t: number;
  value: number;
}

export interface SourceSummary {
  average: number;
  max: Extreme;
  min: Extreme;
}

// Ties resolve to the earliest slot.
export function summarize(points: SourcePoint[]): SourceSummary | null {
  let sum = 0;
  let count = 0;
  let max: Extreme | null = null;
  let min: Extreme | null = null;
  for (const { t, perc } of points) {
    if (perc === null) continue;
    sum += perc;
    count += 1;
    if (!max || perc > max.value) max = { t, value: perc };
    if (!min || perc < min.value) min = { t, value: perc };
  }
  if (!max || !min) return null;
  return { average: sum / count, max, min };
}
