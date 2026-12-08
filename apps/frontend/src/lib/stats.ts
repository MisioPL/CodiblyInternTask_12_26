import type { Fuel, Interval } from '../api/types';
import { insertGaps } from './chart';
import { HOUR_MS, SLOT_MS } from './time';

const SIX_HOURS_MS = 6 * HOUR_MS;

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

// One row of the chart for the chosen sources: the share of each of them in the mix, the sum of
// those shares and the sum of their shares of the clean energy. A source with no data in a slot
// adds nothing; a slot with data for none of them is empty.
// The share of a clean source in the clean energy is under `<fuel>Clean` (wind: windClean).
export type CleanKey = `${Fuel}Clean`;
export type StatsRow = { t: number; total: number | null; clean: number | null } & Partial<
  Record<Fuel | CleanKey, number | null>
>;

export const cleanKey = (fuel: Fuel): CleanKey => `${fuel}Clean`;

const capPercent = (value: number): number => Math.min(100, Math.round(value * 10) / 10);

export function toStatsRows(intervals: Interval[], fuels: Fuel[]): StatsRow[] {
  const rows = intervals.map((interval): StatsRow => {
    const row: StatsRow = { t: new Date(interval.from).getTime(), total: null, clean: null };
    for (const fuel of fuels) {
      const entry = interval.fuels.find((item) => item.fuel === fuel);
      row[fuel] = entry?.perc ?? null;
      row[cleanKey(fuel)] = entry?.shareOfClean ?? null;
      if (entry?.perc != null) row.total = (row.total ?? 0) + entry.perc;
      if (entry?.shareOfClean != null) row.clean = (row.clean ?? 0) + entry.shareOfClean;
    }
    // The shares are rounded one by one, so their sum can come out a little over 100 (or with float dust).
    if (row.total != null) row.total = capPercent(row.total);
    if (row.clean != null) row.clean = capPercent(row.clean);
    return row;
  });
  return insertGaps(rows, (t) => ({ t, total: null, clean: null }));
}

// The sum of the chosen sources, in the form the summary is calculated from. The summary is of
// the share in the mix, or, with `measure` "clean", of the share in the clean energy.
export function toCombinedPoints(rows: StatsRow[], measure: 'mix' | 'clean' = 'mix'): SourcePoint[] {
  return rows.map((row) => ({
    t: row.t,
    perc: measure === 'mix' ? row.total : row.clean,
    shareOfClean: row.clean,
  }));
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

export function domainEnd(points: { t: number }[]): number {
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
