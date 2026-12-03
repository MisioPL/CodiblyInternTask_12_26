import { describe, expect, it } from 'vitest';
import { buildIntervals, shareOfClean } from '../../src/modules/energy/intervals.helpers.js';
import type { UkDate } from '../../src/shared/time.js';
import { makeSlot, makeSlots } from '../helpers/slots.js';

const date = (value: string) => value as UkDate;
const fuel = (
  interval: { fuels: { fuel: string; perc: number; shareOfClean?: number | null }[] },
  name: string,
) => interval.fuels.find((entry) => entry.fuel === name)!;

describe('shareOfClean', () => {
  it('is the source share of the clean total, in percent', () => {
    expect(shareOfClean(300, 400)).toBe(75);
  });

  it('rounds to two decimals', () => {
    expect(shareOfClean(100, 300)).toBe(33.33);
    expect(shareOfClean(200, 300)).toBe(66.67);
  });

  it('is null when no clean energy was produced', () => {
    expect(shareOfClean(0, 0)).toBeNull();
  });

  it('is zero for a source that produced nothing while others did', () => {
    expect(shareOfClean(0, 500)).toBe(0);
  });
});

describe('buildIntervals', () => {
  const day = [date('2026-12-04')];

  it('creates one interval per slot with a half hour span', () => {
    const { intervals } = buildIntervals(makeSlots('2026-12-04T00:00:00Z', 3), day);

    expect(intervals).toHaveLength(3);
    expect(intervals[0]).toMatchObject({
      from: '2026-12-04T00:00:00.000Z',
      to: '2026-12-04T00:30:00.000Z',
      date: '2026-12-04',
    });
    expect(intervals[2]).toMatchObject({
      from: '2026-12-04T01:00:00.000Z',
      to: '2026-12-04T01:30:00.000Z',
    });
  });

  it('echoes the requested dates', () => {
    const dates = [date('2026-12-04'), date('2026-12-05')];

    expect(buildIntervals([], dates).dates).toEqual(dates);
  });

  it('keeps every fuel with its share of the whole mix, in a fixed order', () => {
    const slot = makeSlot('2026-12-04T00:00:00Z', { wind: 20, gas: 50, imports: 10 });

    const [interval] = buildIntervals([slot], day).intervals;

    expect(interval!.fuels.map((entry) => entry.fuel)).toEqual([
      'biomass',
      'nuclear',
      'hydro',
      'wind',
      'solar',
      'gas',
      'coal',
      'imports',
      'other',
    ]);
    expect(fuel(interval!, 'wind').perc).toBe(20);
    expect(fuel(interval!, 'gas').perc).toBe(50);
    expect(fuel(interval!, 'imports').perc).toBe(10);
  });

  it('sums only clean sources into cleanShare', () => {
    const slot = makeSlot('2026-12-04T00:00:00Z', {
      biomass: 5,
      nuclear: 10,
      hydro: 2,
      wind: 20,
      solar: 3,
      gas: 40,
      coal: 5,
      imports: 10,
      other: 5,
    });

    expect(buildIntervals([slot], day).intervals[0]!.cleanShare).toBe(40);
  });

  it('computes each clean source share of the clean energy', () => {
    const slot = makeSlot('2026-12-04T00:00:00Z', { wind: 30, solar: 10, gas: 60 });

    const [interval] = buildIntervals([slot], day).intervals;

    expect(fuel(interval!, 'wind').shareOfClean).toBe(75);
    expect(fuel(interval!, 'solar').shareOfClean).toBe(25);
    expect(fuel(interval!, 'hydro').shareOfClean).toBe(0);
  });

  it('makes the clean shares add up to 100', () => {
    const slot = makeSlot('2026-12-04T00:00:00Z', {
      biomass: 7.4,
      nuclear: 11.3,
      hydro: 0.9,
      wind: 17.7,
      solar: 1.3,
      gas: 56.5,
    });

    const [interval] = buildIntervals([slot], day).intervals;
    const total = interval!.fuels.reduce((sum, entry) => sum + (entry.shareOfClean ?? 0), 0);

    expect(total).toBeCloseTo(100, 1);
  });

  it('uses null shares when there is no clean energy at all', () => {
    const slot = makeSlot('2026-12-04T00:00:00Z', { gas: 80, coal: 20 });

    const [interval] = buildIntervals([slot], day).intervals;

    expect(interval!.cleanShare).toBe(0);
    for (const name of ['biomass', 'nuclear', 'hydro', 'wind', 'solar']) {
      expect(fuel(interval!, name).shareOfClean).toBeNull();
    }
    expect(fuel(interval!, 'gas').perc).toBe(80);
  });

  it('omits shareOfClean for non-clean sources', () => {
    const slot = makeSlot('2026-12-04T00:00:00Z', { wind: 30, gas: 70 });

    const [interval] = buildIntervals([slot], day).intervals;

    for (const name of ['gas', 'coal', 'imports', 'other']) {
      expect('shareOfClean' in fuel(interval!, name)).toBe(false);
    }
  });

  it('is exact for fractional percentages', () => {
    const slot = makeSlot('2026-12-04T00:00:00Z', { wind: 0.1, solar: 0.2 });

    const [interval] = buildIntervals([slot], day).intervals;

    expect(interval!.cleanShare).toBe(0.3);
    expect(fuel(interval!, 'wind').shareOfClean).toBe(33.33);
    expect(fuel(interval!, 'solar').shareOfClean).toBe(66.67);
  });

  it('sorts intervals by time', () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 4).reverse();

    const times = buildIntervals(slots, day).intervals.map((interval) => interval.from);

    expect(times).toEqual([...times].sort());
  });

  it('drops slots that belong to other UK days', () => {
    const slots = [
      makeSlot('2026-12-03T23:30:00Z'),
      makeSlot('2026-12-04T00:00:00Z'),
      makeSlot('2026-12-05T00:00:00Z'),
    ];

    const { intervals } = buildIntervals(slots, day);

    expect(intervals.map((interval) => interval.from)).toEqual(['2026-12-04T00:00:00.000Z']);
  });

  it('assigns the UK date, not the UTC date, in summer', () => {
    // 23:30 UTC on 30 June is 00:30 BST on 1 July.
    const slots = [makeSlot('2026-06-30T22:30:00Z'), makeSlot('2026-06-30T23:30:00Z')];

    const { intervals } = buildIntervals(slots, [date('2026-06-30'), date('2026-07-01')]);

    expect(intervals.map((interval) => interval.date)).toEqual(['2026-06-30', '2026-07-01']);
  });

  it('does not invent intervals for gaps in the data', () => {
    const slots = [makeSlot('2026-12-04T00:00:00Z'), makeSlot('2026-12-04T01:00:00Z')];

    const { intervals } = buildIntervals(slots, day);

    expect(intervals.map((interval) => interval.from)).toEqual([
      '2026-12-04T00:00:00.000Z',
      '2026-12-04T01:00:00.000Z',
    ]);
  });

  it('returns no intervals when there is no data', () => {
    expect(buildIntervals([], day).intervals).toEqual([]);
  });

  it('keeps all 46 slots on the day clocks go forward and 50 when they go back', () => {
    const spring = buildIntervals(makeSlots('2026-03-29T00:00:00Z', 46), [date('2026-03-29')]);
    const autumn = buildIntervals(makeSlots('2026-10-24T23:00:00Z', 50), [date('2026-10-25')]);

    expect(spring.intervals).toHaveLength(46);
    expect(autumn.intervals).toHaveLength(50);
  });
});
