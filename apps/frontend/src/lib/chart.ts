import type { ContextSlot } from '../api/types';

export const SLOT_MS = 30 * 60_000;

export interface ContextPoint {
  t: number;
  cleanShare: number | null;
}

// Missing slots become empty points so a chart shows a break instead of a line across the gap.
export function insertGaps<T extends { t: number }>(points: T[], makeGap: (t: number) => T): T[] {
  const result: T[] = [];
  for (const point of points) {
    const previous = result.at(-1);
    if (previous && point.t - previous.t > SLOT_MS) {
      result.push(makeGap(previous.t + SLOT_MS));
    }
    result.push(point);
  }
  return result;
}

export function toContextPoints(context: ContextSlot[]): ContextPoint[] {
  return insertGaps<ContextPoint>(
    context.map((slot) => ({ t: new Date(slot.from).getTime(), cleanShare: slot.cleanShare })),
    (t) => ({ t, cleanShare: null }),
  );
}

const DOMAIN_STEP = 10;

// Percent axis fitted to the data: rounded outwards to a multiple of 10 and kept within 0-100.
// With `fromZero` the lower bound stays at 0 (for shares of the whole mix).
export function percentDomain(values: number[], fromZero = false): [number, number] {
  if (values.length === 0) return [0, 100];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const lower = fromZero ? 0 : Math.max(0, Math.floor(min / DOMAIN_STEP) * DOMAIN_STEP - DOMAIN_STEP);
  const upper = Math.min(100, Math.max(lower + DOMAIN_STEP, Math.ceil(max / DOMAIN_STEP) * DOMAIN_STEP));
  return [lower, upper];
}
