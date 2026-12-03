import { FUELS, type Fuel } from '../../src/modules/energy/energy.constants.js';
import type { Slot } from '../../src/modules/energy/energy.types.js';

export function makeSlot(from: string, overrides: Partial<Record<Fuel, number>> = {}): Slot {
  const fuels = Object.fromEntries(FUELS.map((fuel) => [fuel, 0])) as Record<Fuel, number>;
  return { from: new Date(from), fuels: { ...fuels, ...overrides } };
}

// Half-hour slots starting at `from`, each built by `build(index)`.
export function makeSlots(
  from: string,
  count: number,
  build: (index: number) => Partial<Record<Fuel, number>> = () => ({}),
): Slot[] {
  const start = new Date(from).getTime();
  return Array.from({ length: count }, (_, index) =>
    makeSlot(new Date(start + index * 30 * 60_000).toISOString(), build(index)),
  );
}

export function apiSlot(from: string, to: string, overrides: Partial<Record<Fuel, number>> = {}) {
  return {
    from,
    to,
    generationmix: FUELS.map((fuel) => ({ fuel, perc: overrides[fuel] ?? 0 })),
  };
}
