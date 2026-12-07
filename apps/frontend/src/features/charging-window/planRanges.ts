import type { PlanVariant } from '../../api/types';
import { centeredRange, type DayRange } from '../reservations/gantt';

// Each part of a plan is drawn centred, with the time before and after it.
export const partRanges = (variant: PlanVariant): DayRange[] =>
  variant.parts.map((part) => centeredRange((Date.parse(part.start) + Date.parse(part.end)) / 2));

// One span that covers everything that is drawn for these plans, so that one request serves them all.
export function spanOfPlans(variants: readonly PlanVariant[]): { from: Date; to: Date } | null {
  const ranges = variants.flatMap(partRanges);
  if (ranges.length === 0) return null;
  return {
    from: new Date(Math.min(...ranges.map((range) => range.from.getTime()))),
    to: new Date(Math.max(...ranges.map((range) => range.to.getTime()))),
  };
}
