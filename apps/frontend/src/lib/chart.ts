import type { ContextSlot } from '../api/types';

const SLOT_MS = 30 * 60_000;

export interface ContextPoint {
  t: number;
  cleanShare: number | null;
}

// Missing slots become null points so the chart shows a break instead of a line across the gap.
export function toContextPoints(context: ContextSlot[]): ContextPoint[] {
  const points: ContextPoint[] = [];
  for (const slot of context) {
    const t = new Date(slot.from).getTime();
    const previous = points.at(-1);
    if (previous && t - previous.t > SLOT_MS) {
      points.push({ t: previous.t + SLOT_MS, cleanShare: null });
    }
    points.push({ t, cleanShare: slot.cleanShare });
  }
  return points;
}
