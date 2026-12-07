import { describe, expect, it } from 'vitest';
import {
  bestBlocks,
  findPlanVariants,
  type PlanGrid,
  type PlanVariant,
} from '../../src/modules/plans/plans.algorithm.js';

const allFree = (chargers: number, hours: number) =>
  Array.from({ length: chargers }, () => new Array<boolean>(hours).fill(true));

// Marks hours [from, to) of one charger as taken.
function take(free: boolean[][], charger: number, from: number, to: number): void {
  for (let hour = from; hour < to; hour++) free[charger]![hour] = false;
}

const grid = (scores: (number | null)[], overrides: Partial<PlanGrid> = {}): PlanGrid => ({
  scores,
  free: allFree(1, scores.length),
  cities: [0],
  firstHour: 0,
  ...overrides,
});

const kinds = (variants: PlanVariant[]) => variants.map((variant) => variant.kind);

describe('findPlanVariants', () => {
  // Two peaks of two hours (800 per hour) in a flat 200 landscape.
  const scores = [200, 200, 800, 800, 200, 200, 800, 800, 200];

  it('finds the cleanest block for the continuous plan', () => {
    const [continuous] = findPlanVariants(grid(scores), { hours: 4, maxParts: 1 });

    // Every block of four hours holds one peak hour pair, so they all tie at 2000.
    expect(continuous).toMatchObject({ kind: 'CONTINUOUS', total: 2000 });
    expect(continuous?.blocks).toHaveLength(1);
    expect(continuous?.blocks[0]).toMatchObject({ hours: 4, charger: 0 });
  });

  it('offers a plan with a break when the parts are cleaner than any continuous block', () => {
    const variants = findPlanVariants(grid(scores), { hours: 4, maxParts: 3 });

    expect(kinds(variants)).toEqual(['CONTINUOUS', 'WITH_BREAKS']);
    expect(variants[1]).toEqual({
      kind: 'WITH_BREAKS',
      total: 3200,
      blocks: [
        { first: 2, hours: 2, charger: 0 },
        { first: 6, hours: 2, charger: 0 },
      ],
    });
  });

  it('only returns the continuous plan when maxParts is 1', () => {
    expect(kinds(findPlanVariants(grid(scores), { hours: 4, maxParts: 1 }))).toEqual(['CONTINUOUS']);
  });

  it('leaves out a plan that is not cleaner than the simpler ones', () => {
    // Flat scores: nothing beats the continuous block, whatever the number of parts.
    const flat = new Array<number>(8).fill(500);

    const variants = findPlanVariants(grid(flat), { hours: 3, maxParts: 3 });

    expect(variants).toHaveLength(1);
    expect(variants[0]).toMatchObject({ kind: 'CONTINUOUS', total: 1500 });
  });

  it('offers a charger change when each charger is free for only one of the peaks', () => {
    const free = allFree(2, scores.length);
    take(free, 0, 6, 8);
    take(free, 1, 2, 4);

    const variants = findPlanVariants(grid(scores, { free, cities: [0, 0] }), { hours: 4, maxParts: 3 });

    // One charger alone gets only one peak, so the breaks plan is no better than the continuous one.
    expect(kinds(variants)).toEqual(['CONTINUOUS', 'WITH_CHARGER_CHANGE']);
    expect(variants[1]).toEqual({
      kind: 'WITH_CHARGER_CHANGE',
      total: 3200,
      blocks: [
        { first: 2, hours: 2, charger: 0 },
        { first: 6, hours: 2, charger: 1 },
      ],
    });
  });

  it('never changes chargers between two cities', () => {
    const free = allFree(2, scores.length);
    take(free, 0, 6, 8);
    take(free, 1, 2, 4);

    const variants = findPlanVariants(grid(scores, { free, cities: [0, 1] }), { hours: 4, maxParts: 3 });

    expect(kinds(variants)).toEqual(['CONTINUOUS']);
  });

  it('changes chargers inside the city that is better, with a charger left over in the other city', () => {
    const free = allFree(3, scores.length);
    take(free, 0, 6, 8);
    take(free, 1, 2, 4);
    take(free, 2, 0, scores.length);

    const variants = findPlanVariants(grid(scores, { free, cities: [0, 0, 1] }), { hours: 4, maxParts: 3 });

    const change = variants.find((variant) => variant.kind === 'WITH_CHARGER_CHANGE');
    expect(change?.blocks.map((block) => block.charger).sort()).toEqual([0, 1]);
  });

  it('allows a charger change straight after a part, without a break', () => {
    // Each charger is free for two hours only, so four hours need both, back to back.
    const free = allFree(2, 6);
    take(free, 0, 2, 6);
    take(free, 1, 0, 2);
    take(free, 1, 4, 6);

    const variants = findPlanVariants(grid([100, 100, 100, 100, 100, 100], { free, cities: [0, 0] }), {
      hours: 4,
      maxParts: 2,
    });

    // No single charger is free for four hours, so there is no continuous plan at all.
    expect(variants).toEqual([
      {
        kind: 'WITH_CHARGER_CHANGE',
        total: 400,
        blocks: [
          { first: 0, hours: 2, charger: 0 },
          { first: 2, hours: 2, charger: 1 },
        ],
      },
    ]);
  });

  it('stays on the same charger when it is free for the next part as well', () => {
    const free = allFree(2, scores.length);
    take(free, 1, 2, 4);

    const variants = findPlanVariants(grid(scores, { free, cities: [0, 0] }), { hours: 4, maxParts: 3 });
    const withBreaks = variants.find((variant) => variant.kind === 'WITH_BREAKS');

    expect(withBreaks?.blocks.map((block) => block.charger)).toEqual([0, 0]);
  });

  it('prefers fewer parts when the total is the same', () => {
    const flat = new Array<number>(6).fill(300);

    const [plan] = findPlanVariants(grid(flat), { hours: 3, maxParts: 3 });

    expect(plan?.blocks).toHaveLength(1);
  });

  it('does not use an hour without data, but may skip over it', () => {
    const withGap = [800, 800, null, 800, 800, 200];

    const variants = findPlanVariants(grid(withGap), { hours: 4, maxParts: 3 });

    // The gap leaves no four hours in a row, so only the plan with a break remains.
    expect(kinds(variants)).toEqual(['WITH_BREAKS']);
    expect(variants[0]?.total).toBe(3200);
    expect(variants[0]?.blocks.some((block) => block.first <= 2 && block.first + block.hours > 2)).toBe(
      false,
    );
  });

  it('starts no earlier than the first hour', () => {
    const variants = findPlanVariants(grid(scores, { firstHour: 4 }), { hours: 2, maxParts: 2 });

    expect(variants[0]?.blocks).toEqual([{ first: 6, hours: 2, charger: 0 }]);
  });

  it('returns nothing when no charger is free long enough', () => {
    const free = allFree(1, 4);
    take(free, 0, 1, 2);

    expect(findPlanVariants(grid([1, 1, 1, 1], { free }), { hours: 3, maxParts: 1 })).toEqual([]);
  });

  it('returns nothing when there are fewer hours than needed', () => {
    expect(findPlanVariants(grid([1, 1]), { hours: 3, maxParts: 3 })).toEqual([]);
  });

  it('can split into three parts when that is cleanest', () => {
    const three = [900, 100, 900, 100, 900, 100];

    const variants = findPlanVariants(grid(three), { hours: 3, maxParts: 3 });

    expect(variants.at(-1)?.blocks).toHaveLength(3);
    expect(variants.at(-1)?.total).toBe(2700);
  });

  it('does not use more parts than allowed', () => {
    const three = [900, 100, 900, 100, 900, 100];

    const variants = findPlanVariants(grid(three), { hours: 3, maxParts: 2 });

    // With two parts the best is 1900, which a continuous block reaches too.
    expect(variants).toHaveLength(1);
    expect(variants[0]).toMatchObject({ kind: 'CONTINUOUS', total: 1900 });
  });
});

// A simple linear congruential generator, so that a failure can be repeated.
function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  return { next, int: (below: number) => Math.floor(next() * below) };
}

// The best total by trying everything: every way to skip hours or to start a block of 1..hours
// hours that fits `reach`, with at most `maxParts` blocks.
function bruteForce(
  scores: readonly (number | null)[],
  reach: readonly number[],
  hours: number,
  maxParts: number,
  firstHour: number,
): number | null {
  let best: number | null = null;
  const search = (hour: number, charged: number, parts: number, total: number): void => {
    if (charged === hours) {
      if (best === null || total > best) best = total;
      return;
    }
    if (hour >= scores.length) return;
    search(hour + 1, charged, parts, total);
    if (parts === maxParts) return;
    let sum = 0;
    for (let length = 1; length <= Math.min(hours - charged, reach[hour] ?? 0); length++) {
      const score = scores[hour + length - 1];
      if (score === null || score === undefined) break;
      sum += score;
      search(hour + length, charged + length, parts + 1, total + sum);
    }
  };
  search(firstHour, 0, 0, 0);
  return best;
}

function runsOf(free: readonly (readonly boolean[])[], hourCount: number): number[][] {
  return free.map((row) => {
    const run = new Array<number>(hourCount + 1).fill(0);
    for (let hour = hourCount - 1; hour >= 0; hour--)
      run[hour] = row[hour] ? (run[hour + 1] as number) + 1 : 0;
    return run;
  });
}

describe('against brute force', () => {
  it('bestBlocks finds the best total and a valid plan (3000 random cases)', () => {
    const rng = random(2026);
    for (let round = 0; round < 3000; round++) {
      const hourCount = 4 + rng.int(12);
      const hours = 1 + rng.int(5);
      const maxParts = 1 + rng.int(3);
      const firstHour = rng.int(3);
      const scores = Array.from({ length: hourCount }, () => (rng.next() < 0.1 ? null : rng.int(2000)));
      const free = Array.from({ length: 1 + rng.int(3) }, () =>
        Array.from({ length: hourCount }, () => rng.next() < 0.8),
      );
      const runs = runsOf(free, hourCount);
      const reach = Array.from({ length: hourCount }, (_, hour) =>
        Math.max(...runs.map((run) => run[hour] as number)),
      );
      const context = JSON.stringify({ round, hourCount, hours, maxParts, firstHour });

      const found = bestBlocks(scores, reach, hours, maxParts, firstHour);

      expect(found?.total ?? null, context).toBe(bruteForce(scores, reach, hours, maxParts, firstHour));
      if (!found) continue;
      expect(
        found.blocks.reduce((sum, block) => sum + block.length, 0),
        context,
      ).toBe(hours);
      expect(found.blocks.length, context).toBeLessThanOrEqual(maxParts);
      let end = firstHour;
      for (const block of found.blocks) {
        expect(block.first, context).toBeGreaterThanOrEqual(end);
        expect(block.length, context).toBeLessThanOrEqual(reach[block.first] as number);
        end = block.first + block.length;
      }
      const recomputed = found.blocks.reduce(
        (sum, block) =>
          sum +
          scores
            .slice(block.first, block.first + block.length)
            .reduce<number>((s, score) => s + (score ?? 0), 0),
        0,
      );
      expect(recomputed, context).toBe(found.total);
    }
  });

  it('findPlanVariants matches the definition of each variant (3000 random cases)', () => {
    const rng = random(77);
    for (let round = 0; round < 3000; round++) {
      const hourCount = 4 + rng.int(11);
      const hours = 1 + rng.int(5);
      const maxParts = 1 + rng.int(3);
      const firstHour = rng.int(3);
      const chargerCount = 1 + rng.int(4);
      const scores = Array.from({ length: hourCount }, () => (rng.next() < 0.1 ? null : rng.int(2000)));
      const free = Array.from({ length: chargerCount }, () =>
        Array.from({ length: hourCount }, () => rng.next() < 0.75),
      );
      const cities = Array.from({ length: chargerCount }, () => rng.int(2));
      const runs = runsOf(free, hourCount);
      const context = JSON.stringify({ round, hourCount, hours, maxParts, firstHour, cities });

      const reachOf = (chargers: number[]) =>
        Array.from({ length: hourCount }, (_, hour) =>
          Math.max(0, ...chargers.map((charger) => runs[charger]![hour] as number)),
        );
      const everyCharger = free.map((_, charger) => charger);
      const best = (reach: number[], parts: number) => bruteForce(scores, reach, hours, parts, firstHour);

      const continuous = best(reachOf(everyCharger), 1);
      const expected: [string, number][] = [];
      let cleanest = -1;
      if (continuous !== null) {
        expected.push(['CONTINUOUS', continuous]);
        cleanest = continuous;
      }
      if (maxParts > 1) {
        const breaks = Math.max(
          -1,
          ...everyCharger.map((charger) => best(reachOf([charger]), maxParts) ?? -1),
        );
        const change = Math.max(
          -1,
          ...[...new Set(cities)].map(
            (city) =>
              best(reachOf(everyCharger.filter((charger) => cities[charger] === city)), maxParts) ?? -1,
          ),
        );
        if (breaks > cleanest) {
          expected.push(['WITH_BREAKS', breaks]);
          cleanest = breaks;
        }
        if (change > cleanest) expected.push(['WITH_CHARGER_CHANGE', change]);
      }

      const variants = findPlanVariants({ scores, free, cities, firstHour }, { hours, maxParts });

      expect(
        variants.map((variant) => [variant.kind, variant.total]),
        context,
      ).toEqual(expected);

      for (const variant of variants) {
        expect(
          variant.blocks.reduce((sum, block) => sum + block.hours, 0),
          context,
        ).toBe(hours);
        for (const block of variant.blocks) {
          expect(runs[block.charger]![block.first] as number, context).toBeGreaterThanOrEqual(block.hours);
        }
        const chargers = new Set(variant.blocks.map((block) => block.charger));
        if (variant.kind === 'CONTINUOUS') expect(variant.blocks, context).toHaveLength(1);
        if (variant.kind === 'WITH_BREAKS') expect(chargers.size, context).toBe(1);
        if (variant.kind === 'WITH_CHARGER_CHANGE') {
          expect(new Set([...chargers].map((charger) => cities[charger])).size, context).toBe(1);
        }
      }
    }
  });
});

describe('bestBlocks on a grid of half-hour cells', () => {
  it('finds a block that starts on the half hour, whole hours long', () => {
    // Cells of 30 minutes; the two clean hours begin at cell 3 (the half hour).
    const scores = [1, 1, 1, 9, 9, 9, 9, 1, 1, 1];
    const reach = scores.map((_, t) => scores.length - t);

    const found = bestBlocks(scores, reach, 2, 1, 0, 2);

    expect(found).toEqual({ total: 36, blocks: [{ first: 3, length: 4 }] });
  });

  it('splits a charge into parts that are whole hours', () => {
    const scores = [9, 9, 1, 1, 1, 1, 9, 9, 1, 1];
    const reach = scores.map((_, t) => scores.length - t);

    const found = bestBlocks(scores, reach, 2, 2, 0, 2);

    expect(found?.blocks).toEqual([
      { first: 0, length: 2 },
      { first: 6, length: 2 },
    ]);
    expect(found?.total).toBe(36);
  });

  it('counts the hours of a plan in the blocks it returns', () => {
    const scores = [1, 1, 9, 9, 9, 9, 1, 1];
    const free = [scores.map(() => true)];

    const [plan] = findPlanVariants(
      { scores, free, cities: [0], firstHour: 0, cellsPerHour: 2 },
      { hours: 2, maxParts: 1 },
    );

    expect(plan?.blocks).toEqual([{ first: 2, hours: 2, charger: 0 }]);
  });
});
