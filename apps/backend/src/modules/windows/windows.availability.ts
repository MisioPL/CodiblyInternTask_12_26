import { SLOTS_PER_HOUR } from '../energy/energy.constants.js';

// The window search with charger availability, as a pure function over a grid of 30-minute slots.
// Slot i is the half hour that starts i slots after the start of the grid.

export interface AvailabilityInput {
  // Clean share of each slot in tenths of a percent; null where the forecast has no data.
  scores: readonly (number | null)[];
  // free[c][i]: charger c has no reservation in slot i.
  free: readonly (readonly boolean[])[];
  // Window length in slots.
  length: number;
  // First slot a window may start at (earlier ones are in the past).
  firstStart: number;
}

export interface FoundWindow {
  first: number;
  // Sum of the slot scores, in tenths of a percent.
  total: number;
  // Chargers (indexes) that are free for the whole window.
  chargers: number[];
}

export interface FoundFragment {
  first: number;
  // Always a whole number of hours, so an even number of slots.
  slots: number;
  total: number;
  chargers: number[];
}

export interface AvailabilityResult {
  // Cleanest window, whether or not a charger is free for it. Null without a full window of data.
  ideal: FoundWindow | null;
  // Cleanest window for which at least one charger is free for its whole length.
  bestAvailable: FoundWindow | null;
  // When the ideal window has no free charger: its longest free part, in whole hours.
  idealShorter: FoundFragment | null;
}

// O(T*C + T): `run[c][t]` is how many slots in a row, from t on, charger c is free. A window
// starting at s fits charger c exactly when run[c][s] >= length, so every start is checked
// against all chargers once, and sums over prefixes give the score of a window in O(1).
export function findAvailableWindows({
  scores,
  free,
  length,
  firstStart,
}: AvailabilityInput): AvailabilityResult {
  const slotCount = scores.length;
  const sums = new Array<number>(slotCount + 1).fill(0);
  const gaps = new Array<number>(slotCount + 1).fill(0);
  scores.forEach((score, index) => {
    sums[index + 1] = (sums[index] as number) + (score ?? 0);
    gaps[index + 1] = (gaps[index] as number) + (score === null ? 1 : 0);
  });

  const runs = free.map((row) => {
    const run = new Array<number>(slotCount + 1).fill(0);
    for (let slot = slotCount - 1; slot >= 0; slot--) {
      run[slot] = row[slot] ? (run[slot + 1] as number) + 1 : 0;
    }
    return run;
  });
  const chargersFreeFor = (first: number, slots: number) =>
    runs.flatMap((run, charger) => ((run[first] as number) >= slots ? [charger] : []));

  let ideal: FoundWindow | null = null;
  let bestAvailable: FoundWindow | null = null;

  for (let first = Math.max(firstStart, 0); first + length <= slotCount; first++) {
    if ((gaps[first + length] as number) - (gaps[first] as number) > 0) continue;

    const total = (sums[first + length] as number) - (sums[first] as number);
    const chargers = chargersFreeFor(first, length);

    if (ideal === null || total > ideal.total) ideal = { first, total, chargers };
    if (chargers.length > 0 && (bestAvailable === null || total > bestAvailable.total)) {
      bestAvailable = { first, total, chargers };
    }
  }

  const idealShorter =
    ideal && ideal.chargers.length === 0
      ? longestFreeFragment(ideal.first, length, runs, sums, chargersFreeFor)
      : null;

  return { ideal, bestAvailable, idealShorter };
}

// The longest part of the window [first, first + length) that one charger has free, counted in
// whole hours. Among equally long parts the cleaner one wins, then the earlier one.
function longestFreeFragment(
  first: number,
  length: number,
  runs: readonly (readonly number[])[],
  sums: readonly number[],
  chargersFreeFor: (first: number, slots: number) => number[],
): FoundFragment | null {
  const end = first + length;
  let best: { first: number; slots: number; total: number } | null = null;

  for (let start = first; start < end; start++) {
    for (const run of runs) {
      const slots = Math.floor(Math.min(run[start] as number, end - start) / SLOTS_PER_HOUR) * SLOTS_PER_HOUR;
      if (slots === 0) continue;

      const total = (sums[start + slots] as number) - (sums[start] as number);
      const better =
        best === null ||
        slots > best.slots ||
        // Same length: compare averages without dividing, total / slots > best.total / best.slots.
        (slots === best.slots && total > best.total);
      if (better) best = { first: start, slots, total };
    }
  }

  return best && { ...best, chargers: chargersFreeFor(best.first, best.slots) };
}
