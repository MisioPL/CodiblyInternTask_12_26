import type { Fuel } from './energy.constants.js';
import type { Slot } from './energy.types.js';

// Percentages have one decimal place; working in tenths keeps the sums exact and makes ties
// between windows compare reliably.
export const TENTHS = 10;

// The share of the given fuels in one slot, in tenths of a percent.
export function scoreInTenths(slot: Slot, fuels: readonly Fuel[]): number {
  return fuels.reduce((sum, fuel) => sum + Math.round(slot.fuels[fuel] * TENTHS), 0);
}

export function roundToHundredths(value: number): number {
  return Math.round(value * 100) / 100;
}
