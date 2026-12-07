import { prefixSums } from '../windows/windows.grid.js';

// Charging plans with breaks, as pure functions over a grid of equal cells: an hour each by default,
// or half an hour (cellsPerHour 2), which lets a part start on the half hour like a reservation.
// Cell t is the one that starts t cells after the start of the grid. A part is always a whole
// number of hours long.

export interface PlanGrid {
  // Clean share of each cell in tenths of a percent (for an hour cell the sum of its two
  // half-hour scores); null where the forecast has no data for the cell.
  scores: readonly (number | null)[];
  // free[c][t]: charger c has no reservation at any time in hour t.
  free: readonly (readonly boolean[])[];
  // The city of each charger, as an index. A plan may change chargers only inside one city.
  cities: readonly number[];
  // First cell a part may start at (earlier ones are in the past).
  firstHour: number;
  // How many cells make an hour: 1 (default) or 2.
  cellsPerHour?: number;
}

export interface PlanQuery {
  // Hours to charge in total.
  hours: number;
  // The most parts the charging may be split into.
  maxParts: number;
}

export interface PlanBlock {
  // The cell the block starts in.
  first: number;
  hours: number;
  charger: number;
}

export interface FoundPlan {
  // Sum of the hour scores of all parts, in tenths of a percent.
  total: number;
  blocks: PlanBlock[];
}

export type PlanKind = 'CONTINUOUS' | 'WITH_BREAKS' | 'WITH_CHARGER_CHANGE';

export interface PlanVariant extends FoundPlan {
  kind: PlanKind;
}

// A block as the search sees it: its length in cells.
interface Block {
  first: number;
  length: number;
}

// The best way to charge `hours` hours in at most `maxParts` blocks. `reach[t]` is the longest
// block, in cells, that may start in cell t (how long the chosen chargers stay free from t on).
//
// f[t][k][p] is the best total for the hours before t, with k hours charged in p blocks. An hour
// is either skipped or the start of a block of 1..hours hours, so a state has at most 1 + hours
// successors: O(T * hours * maxParts * hours) in all, which is linear in T because the length
// (at most 6 h) and the number of parts (at most 3) are small constants.
export function bestBlocks(
  scores: readonly (number | null)[],
  reach: readonly number[],
  hours: number,
  maxParts: number,
  firstHour: number,
  cellsPerHour = 1,
): { total: number; blocks: Block[] } | null {
  const hourCount = scores.length;
  const start = Math.max(firstHour, 0);
  if (start >= hourCount) return null;

  const { sums, gaps } = prefixSums(scores);

  const cells = hours * cellsPerHour;
  const kCount = cells + 1;
  const pCount = maxParts + 1;
  const size = (hourCount + 1) * kCount * pCount;
  const best = new Array<number>(size).fill(Number.NEGATIVE_INFINITY);
  // 0: the hour before was skipped; L > 0: a block of L hours ends here.
  const choice = new Array<number>(size).fill(0);
  const at = (t: number, k: number, p: number) => (t * kCount + k) * pCount + p;

  const relax = (t: number, k: number, p: number, value: number, how: number) => {
    const index = at(t, k, p);
    if (value > (best[index] as number)) {
      best[index] = value;
      choice[index] = how;
    }
  };

  best[at(start, 0, 0)] = 0;
  for (let t = start; t < hourCount; t++) {
    for (let k = 0; k <= cells; k++) {
      for (let p = 0; p <= maxParts; p++) {
        const current = best[at(t, k, p)] as number;
        if (current === Number.NEGATIVE_INFINITY) continue;

        relax(t + 1, k, p, current, 0);
        if (p === maxParts) continue;
        const longest = Math.min(cells - k, reach[t] ?? 0, hourCount - t);
        for (let length = cellsPerHour; length <= longest; length += cellsPerHour) {
          if ((gaps[t + length] as number) - (gaps[t] as number) > 0) break;
          const gain = (sums[t + length] as number) - (sums[t] as number);
          relax(t + length, k + length, p + 1, current + gain, length);
        }
      }
    }
  }

  // Fewer parts win a tie: they are simpler to follow.
  let bestParts = 0;
  let total = Number.NEGATIVE_INFINITY;
  for (let p = 1; p <= maxParts; p++) {
    const value = best[at(hourCount, cells, p)] as number;
    if (value > total) {
      total = value;
      bestParts = p;
    }
  }
  if (bestParts === 0) return null;

  const blocks: Block[] = [];
  let [t, k, p] = [hourCount, cells, bestParts];
  while (t > start) {
    const how = choice[at(t, k, p)] as number;
    if (how === 0) {
      t -= 1;
    } else {
      blocks.push({ first: t - how, length: how });
      t -= how;
      k -= how;
      p -= 1;
    }
  }
  return { total, blocks: blocks.reverse() };
}

// How many hours in a row, from t on, each charger stays free.
function freeRuns(free: readonly (readonly boolean[])[], hourCount: number): number[][] {
  return free.map((row) => {
    const run = new Array<number>(hourCount + 1).fill(0);
    for (let t = hourCount - 1; t >= 0; t--) run[t] = row[t] ? (run[t + 1] as number) + 1 : 0;
    return run;
  });
}

const maxAt = (runs: readonly (readonly number[])[], chargers: readonly number[], t: number) =>
  chargers.reduce((most, charger) => Math.max(most, runs[charger]?.[t] ?? 0), 0);

// Puts each block on a charger of `chargers` that is free for all of it, staying on the charger
// of the previous block when that fits, so a plan changes chargers only when it has to.
function assignChargers(
  blocks: readonly Block[],
  chargers: readonly number[],
  runs: readonly (readonly number[])[],
  cellsPerHour: number,
): PlanBlock[] {
  let previous: number | null = null;
  return blocks.map((block) => {
    const fits = (charger: number) => (runs[charger]?.[block.first] ?? 0) >= block.length;
    const charger: number = previous !== null && fits(previous) ? previous : (chargers.find(fits) as number);
    previous = charger;
    return { first: block.first, hours: block.length / cellsPerHour, charger };
  });
}

// Up to three plans, each one only when it is strictly cleaner than the simpler ones before it
// (a simpler plan that does not exist counts as the worst possible):
//  - CONTINUOUS: one block on one charger;
//  - WITH_BREAKS: up to `maxParts` blocks, all on the same charger;
//  - WITH_CHARGER_CHANGE: up to `maxParts` blocks that may move between the chargers of one city.
export function findPlanVariants(grid: PlanGrid, { hours, maxParts }: PlanQuery): PlanVariant[] {
  const { scores, free, cities, firstHour, cellsPerHour = 1 } = grid;
  const hourCount = scores.length;
  const runs = freeRuns(free, hourCount);
  const all = free.map((_, charger) => charger);
  const variants: PlanVariant[] = [];

  const reachOf = (chargers: readonly number[]) =>
    Array.from({ length: hourCount }, (_, t) => maxAt(runs, chargers, t));

  // Without a free stretch long enough there is no continuous plan, but one with breaks or a
  // charger change may still exist.
  let cleanest = Number.NEGATIVE_INFINITY;
  const continuous = bestBlocks(scores, reachOf(all), hours, 1, firstHour, cellsPerHour);
  if (continuous) {
    const [block] = continuous.blocks as [Block];
    variants.push({
      kind: 'CONTINUOUS',
      total: continuous.total,
      blocks: assignChargers([block], all, runs, cellsPerHour),
    });
    cleanest = continuous.total;
  }
  if (maxParts === 1) return variants;

  let withBreaks: PlanVariant | null = null;
  for (const charger of all) {
    const found = bestBlocks(scores, reachOf([charger]), hours, maxParts, firstHour, cellsPerHour);
    if (found && (withBreaks === null || found.total > withBreaks.total)) {
      withBreaks = {
        kind: 'WITH_BREAKS',
        total: found.total,
        blocks: assignChargers(found.blocks, [charger], runs, cellsPerHour),
      };
    }
  }
  if (withBreaks && withBreaks.total > cleanest) {
    variants.push(withBreaks);
    cleanest = withBreaks.total;
  }

  let withChange: PlanVariant | null = null;
  for (const city of new Set(cities)) {
    const inCity = all.filter((charger) => cities[charger] === city);
    const found = bestBlocks(scores, reachOf(inCity), hours, maxParts, firstHour, cellsPerHour);
    if (found && (withChange === null || found.total > withChange.total)) {
      withChange = {
        kind: 'WITH_CHARGER_CHANGE',
        total: found.total,
        blocks: assignChargers(found.blocks, inCity, runs, cellsPerHour),
      };
    }
  }
  if (withChange && withChange.total > cleanest) variants.push(withChange);

  return variants;
}
