import { describe, expect, it } from 'vitest';
import {
  findAvailableWindows,
  type AvailabilityInput,
  type AvailabilityResult,
} from '../../src/modules/windows/windows.availability.js';

const allFree = (chargers: number, slots: number) =>
  Array.from({ length: chargers }, () => new Array<boolean>(slots).fill(true));

// Marks slots [from, to) of one charger as taken.
function take(free: boolean[][], charger: number, from: number, to: number): void {
  for (let slot = from; slot < to; slot++) free[charger]![slot] = false;
}

const input = (
  overrides: Partial<AvailabilityInput> & Pick<AvailabilityInput, 'scores'>,
): AvailabilityInput => ({
  free: allFree(2, overrides.scores.length),
  length: 4,
  firstStart: 0,
  ...overrides,
});

describe('findAvailableWindows', () => {
  // Slots 0-9, a peak of 80 at slots 4-7 and 20 everywhere else.
  const scores = [200, 200, 200, 200, 800, 800, 800, 800, 200, 200];

  it('finds the ideal window and it is available when a charger is free', () => {
    const result = findAvailableWindows(input({ scores }));

    expect(result.ideal).toEqual({ first: 4, total: 3200, chargers: [0, 1] });
    expect(result.bestAvailable).toEqual(result.ideal);
    expect(result.idealShorter).toBeNull();
  });

  it('lists only the chargers that are free for the whole window', () => {
    const free = allFree(3, scores.length);
    take(free, 0, 5, 6);
    take(free, 2, 0, 5);

    const result = findAvailableWindows(input({ scores, free }));

    // Charger 0 is taken inside the window, charger 2 only until slot 5 (the window starts at 4).
    expect(result.ideal?.chargers).toEqual([1]);
  });

  it('keeps the ideal window when every charger is taken and offers the best free one', () => {
    const free = allFree(2, scores.length);
    take(free, 0, 4, 8);
    take(free, 1, 4, 8);

    const result = findAvailableWindows(input({ scores, free }));

    expect(result.ideal).toEqual({ first: 4, total: 3200, chargers: [] });
    // Windows that avoid slots 4-7 completely: 0-3 and 8-... (only 0-3 fits, 8-9 is too short).
    expect(result.bestAvailable).toEqual({ first: 0, total: 800, chargers: [0, 1] });
  });

  it('prefers a partly overlapping window over a flat one when it is free', () => {
    const free = allFree(1, scores.length);
    take(free, 0, 4, 6);

    // Window 6-9 (two peak slots + two flat) beats the flat windows and is free.
    const result = findAvailableWindows(input({ scores, free }));

    expect(result.bestAvailable).toEqual({ first: 6, total: 2000, chargers: [0] });
  });

  describe('the longest free part of the ideal window', () => {
    it('is empty while some charger is free for the whole window', () => {
      expect(findAvailableWindows(input({ scores })).idealShorter).toBeNull();
    });

    it('is the longest free stretch of any charger, in whole hours', () => {
      const free = allFree(2, scores.length);
      take(free, 0, 4, 6); // charger 0 free at slots 6-7 (1 h)
      take(free, 1, 7, 8); // charger 1 free at slots 4-6 (3 slots)

      const result = findAvailableWindows(input({ scores, free }));

      // Three free slots count as 1 h, which is the same as charger 0's, so the earlier start wins.
      expect(result.idealShorter).toEqual({ first: 4, slots: 2, total: 1600, chargers: [1] });
    });

    it('counts a stretch of three slots as one hour, not an hour and a half', () => {
      const free = allFree(2, scores.length);
      take(free, 0, 4, 6); // free 6-7: 1 h
      take(free, 1, 4, 5); // free 5-7: 3 slots = 1 h

      const result = findAvailableWindows(input({ scores, free }));

      expect(result.idealShorter?.slots).toBe(2);
    });

    it('chooses the cleaner of two equally long stretches', () => {
      const uneven = [200, 200, 200, 200, 300, 300, 900, 900, 200, 200];
      const free = allFree(2, uneven.length);
      take(free, 0, 6, 8); // charger 0 is free at 4-5 (30 + 30)
      take(free, 1, 4, 6); // charger 1 is free at 6-7 (90 + 90)

      const result = findAvailableWindows(input({ scores: uneven, free }));

      expect(result.ideal).toMatchObject({ first: 4, chargers: [] });
      expect(result.idealShorter).toEqual({ first: 6, slots: 2, total: 1800, chargers: [1] });
    });

    it('lists every charger that is free for the chosen part', () => {
      const free = allFree(3, scores.length);
      take(free, 0, 4, 6);
      take(free, 1, 4, 6);
      take(free, 2, 6, 8);

      const result = findAvailableWindows(input({ scores, free }));

      // 4-5 is free only on charger 2, 6-7 is free on chargers 0 and 1: same length and total,
      // the earlier part wins.
      expect(result.idealShorter).toEqual({ first: 4, slots: 2, total: 1600, chargers: [2] });
    });

    it('is empty when no charger has a whole free hour inside the window', () => {
      const free = allFree(2, scores.length);
      for (const slot of [4, 6]) {
        take(free, 0, slot, slot + 1);
        take(free, 1, slot + 1, slot + 2);
      }

      // Every charger is free in isolated half hours only.
      expect(findAvailableWindows(input({ scores, free })).idealShorter).toBeNull();
    });

    it('stays inside the ideal window', () => {
      const free = allFree(1, scores.length);
      take(free, 0, 4, 5);

      const result = findAvailableWindows(input({ scores, free }));

      // The free run goes on to slot 9, but only slots 5-7 are inside the ideal window.
      expect(result.idealShorter).toEqual({ first: 5, slots: 2, total: 1600, chargers: [0] });
    });
  });

  it('breaks ties in favour of the earlier window', () => {
    const flat = [500, 500, 500, 500, 500, 500, 500, 500];

    const result = findAvailableWindows(input({ scores: flat }));

    expect(result.ideal?.first).toBe(0);
    expect(result.bestAvailable?.first).toBe(0);
  });

  it('skips windows that contain a gap in the data', () => {
    const gappy = [900, 900, null, 900, 100, 100, 100, 100];

    const result = findAvailableWindows(input({ scores: gappy }));

    // Windows 0-3, 1-4 and 2-5 contain the gap; 3-6 is the best of the rest.
    expect(result.ideal).toMatchObject({ first: 3, total: 1200 });
  });

  it('returns nothing without a single complete window', () => {
    expect(findAvailableWindows(input({ scores: [100, 100, null, 100, 100, 100] })).ideal).toBeNull();
    expect(findAvailableWindows(input({ scores: [100, 100, 100] })).ideal).toBeNull();
    expect(findAvailableWindows(input({ scores: [] })).ideal).toBeNull();
  });

  it('does not start windows before the first allowed slot', () => {
    const result = findAvailableWindows(input({ scores, firstStart: 5 }));

    // The peak window at 4 is in the past, so the best remaining one starts at 5.
    expect(result.ideal).toMatchObject({ first: 5, total: 2600 });
  });

  it('allows a window that starts exactly at the first allowed slot', () => {
    expect(findAvailableWindows(input({ scores, firstStart: 4 })).ideal?.first).toBe(4);
  });

  it('works without any chargers: nothing is available', () => {
    const result = findAvailableWindows(input({ scores, free: [] }));

    expect(result.ideal).toEqual({ first: 4, total: 3200, chargers: [] });
    expect(result.bestAvailable).toBeNull();
    expect(result.idealShorter).toBeNull();
  });

  it('works when the window is as long as all the data', () => {
    const result = findAvailableWindows(input({ scores: [100, 200, 300, 400], length: 4 }));

    expect(result.ideal).toEqual({ first: 0, total: 1000, chargers: [0, 1] });
  });

  it('treats a reservation that ends exactly where the window starts as no obstacle', () => {
    const free = allFree(1, scores.length);
    take(free, 0, 0, 4);
    take(free, 0, 8, 10);

    expect(findAvailableWindows(input({ scores, free })).ideal?.chargers).toEqual([0]);
  });
});

// A reference implementation that tries every start, charger and length.
function bruteForce({ scores, free, length, firstStart }: AvailabilityInput): AvailabilityResult {
  const slotFree = (charger: number, from: number, slots: number) =>
    free[charger]!.slice(from, from + slots).every(Boolean);
  const totalOf = (from: number, slots: number) =>
    scores.slice(from, from + slots).reduce<number>((sum, score) => sum + (score ?? 0), 0);
  const hasData = (from: number, slots: number) => scores.slice(from, from + slots).every((s) => s !== null);

  let ideal: AvailabilityResult['ideal'] = null;
  let bestAvailable: AvailabilityResult['bestAvailable'] = null;

  for (let first = Math.max(firstStart, 0); first + length <= scores.length; first++) {
    if (!hasData(first, length)) continue;
    const total = totalOf(first, length);
    const chargers = free.flatMap((_row, charger) => (slotFree(charger, first, length) ? [charger] : []));
    if (!ideal || total > ideal.total) ideal = { first, total, chargers };
    if (chargers.length > 0 && (!bestAvailable || total > bestAvailable.total)) {
      bestAvailable = { first, total, chargers };
    }
  }

  let idealShorter: AvailabilityResult['idealShorter'] = null;
  if (ideal && ideal.chargers.length === 0) {
    for (let start = ideal.first; start < ideal.first + length; start++) {
      for (let hours = 1; start + hours * 2 <= ideal.first + length; hours++) {
        const slots = hours * 2;
        if (!free.some((_row, charger) => slotFree(charger, start, slots))) continue;
        const total = totalOf(start, slots);
        if (
          !idealShorter ||
          slots > idealShorter.slots ||
          (slots === idealShorter.slots && total > idealShorter.total)
        ) {
          const chargers = free.flatMap((_row, charger) =>
            slotFree(charger, start, slots) ? [charger] : [],
          );
          idealShorter = { first: start, slots, total, chargers };
        }
      }
    }
  }

  return { ideal, bestAvailable, idealShorter };
}

// Small deterministic generator, so a failure can be reproduced from its case number.
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInput(seed: number): AvailabilityInput {
  const next = random(seed);
  const pick = (max: number) => Math.floor(next() * (max + 1));
  const slotCount = 2 + pick(34);
  // Few distinct scores make ties between windows common.
  const scores = Array.from({ length: slotCount }, () => (next() < 0.06 ? null : pick(4) * 100));
  const chargers = pick(4);
  const free = Array.from({ length: chargers }, () => {
    const row = new Array<boolean>(slotCount).fill(true);
    for (let block = 0; block < 1 + pick(3); block++) {
      const from = pick(slotCount - 1);
      take([row], 0, from, from + 1 + pick(8));
    }
    return row;
  });
  return { scores, free, length: 2 * (1 + pick(5)), firstStart: pick(Math.floor(slotCount / 2)) };
}

describe('findAvailableWindows against a brute-force search', () => {
  it.each(Array.from({ length: 1500 }, (_, index) => index))('random case %i', (seed) => {
    const generated = randomInput(seed);

    expect(findAvailableWindows(generated)).toEqual(bruteForce(generated));
  });

  it('covers cases with and without a free ideal window', () => {
    const outcomes = Array.from({ length: 1500 }, (_, seed) => findAvailableWindows(randomInput(seed)));

    expect(outcomes.some((result) => result.ideal && result.ideal.chargers.length > 0)).toBe(true);
    expect(outcomes.some((result) => result.ideal && result.ideal.chargers.length === 0)).toBe(true);
    expect(outcomes.some((result) => result.idealShorter !== null)).toBe(true);
    expect(outcomes.some((result) => result.bestAvailable === null && result.ideal !== null)).toBe(true);
    expect(outcomes.some((result) => result.ideal === null)).toBe(true);
  });
});
