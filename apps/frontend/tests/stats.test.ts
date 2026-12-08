import { describe, expect, it } from 'vitest';
import {
  axisTicks,
  dayStarts,
  summarize,
  toCombinedPoints,
  toSourcePoints,
  toStatsRows,
  type SourcePoint,
} from '../src/lib/stats';
import { makeInterval, makeIntervals } from './fixtures';

const HALF_HOUR = 30 * 60_000;
const HOUR = 2 * HALF_HOUR;

describe('toSourcePoints', () => {
  it('maps the share of the chosen source in the mix and in clean energy', () => {
    const points = toSourcePoints(makeIntervals().intervals, 'wind');

    expect(points.map((point) => point.perc)).toEqual([10, 30, 20]);
    expect(points[2]!.shareOfClean).toBeCloseTo(66.67, 1);
  });

  it('has no clean share for a non-clean source', () => {
    const points = toSourcePoints(makeIntervals().intervals, 'gas');

    expect(points.every((point) => point.shareOfClean === null)).toBe(true);
    expect(points[0]!.perc).toBe(90);
  });

  it('gives null when the source is missing from an interval', () => {
    const points = toSourcePoints(makeIntervals().intervals, 'coal');

    expect(points.every((point) => point.perc === null)).toBe(true);
  });

  it('keeps a null clean share when no clean energy was produced', () => {
    const interval = makeInterval('2026-12-05T00:00:00.000Z', '2026-12-05');
    interval.fuels = [{ fuel: 'wind', perc: 0, shareOfClean: null }];

    expect(toSourcePoints([interval], 'wind')[0]).toMatchObject({ perc: 0, shareOfClean: null });
  });

  it('inserts an empty point where slots are missing', () => {
    const points = toSourcePoints(
      [
        makeInterval('2026-12-05T00:00:00.000Z', '2026-12-05'),
        makeInterval('2026-12-05T02:00:00.000Z', '2026-12-05'),
      ],
      'wind',
    );

    expect(points).toHaveLength(3);
    expect(points[1]).toEqual({ t: points[0]!.t + HALF_HOUR, perc: null, shareOfClean: null });
  });

  it('returns nothing for no intervals', () => {
    expect(toSourcePoints([], 'wind')).toEqual([]);
  });
});

describe('dayStarts', () => {
  it('returns the first slot of every day', () => {
    expect(dayStarts(makeIntervals().intervals)).toEqual([
      { date: '2026-12-04', t: Date.parse('2026-12-04T23:00:00.000Z') },
      { date: '2026-12-05', t: Date.parse('2026-12-05T00:00:00.000Z') },
    ]);
  });

  it('returns nothing for no intervals', () => {
    expect(dayStarts([])).toEqual([]);
  });
});

describe('axisTicks', () => {
  it('places a tick every 6 hours from the start of each day', () => {
    const start = Date.parse('2026-12-05T00:00:00.000Z');

    const ticks = axisTicks([{ date: '2026-12-05', t: start }], start + 24 * HOUR);

    expect(ticks).toEqual([0, 6, 12, 18].map((hours) => start + hours * HOUR));
  });

  it('does not go past the end of the data', () => {
    const start = Date.parse('2026-12-05T00:00:00.000Z');

    expect(axisTicks([{ date: '2026-12-05', t: start }], start + 7 * HOUR)).toHaveLength(2);
  });
});

describe('summarize', () => {
  const point = (hour: number, perc: number | null): SourcePoint => ({
    t: Date.parse('2026-12-05T00:00:00.000Z') + hour * HOUR,
    perc,
    shareOfClean: null,
  });

  it('computes the average, maximum and minimum with their times', () => {
    const summary = summarize([point(0, 10), point(1, 40), point(2, 20)]);

    expect(summary?.average).toBeCloseTo(23.33, 1);
    expect(summary?.max).toEqual({ t: point(1, 0).t, value: 40 });
    expect(summary?.min).toEqual({ t: point(0, 0).t, value: 10 });
  });

  it('ignores gaps', () => {
    const summary = summarize([point(0, 10), point(1, null), point(2, 30)]);

    expect(summary?.average).toBe(20);
  });

  it('picks the earliest slot on ties', () => {
    const summary = summarize([point(0, 5), point(1, 5), point(2, 5)]);

    expect(summary?.max.t).toBe(point(0, 0).t);
    expect(summary?.min.t).toBe(point(0, 0).t);
  });

  it('handles a single point', () => {
    const summary = summarize([point(0, 12)]);

    expect(summary).toMatchObject({ average: 12, max: { value: 12 }, min: { value: 12 } });
  });

  it('counts zero as a real value', () => {
    expect(summarize([point(0, 0), point(1, 10)])?.min.value).toBe(0);
  });

  it('returns null when there are no values', () => {
    expect(summarize([])).toBeNull();
    expect(summarize([point(0, null)])).toBeNull();
  });
});

describe('toStatsRows and toCombinedPoints', () => {
  it('keeps the share of every chosen source and their sum', () => {
    const rows = toStatsRows(makeIntervals().intervals, ['wind', 'gas']);

    expect(rows.map((row) => [row.wind, row.gas, row.total])).toEqual([
      [10, 90, 100],
      [30, 70, 100],
      [20, 70, 90],
    ]);
  });

  it('adds up the share of clean energy of the clean sources only', () => {
    const rows = toStatsRows(makeIntervals().intervals, ['wind', 'solar', 'gas']);

    expect(rows[2]!.clean).toBeCloseTo(100, 5);
    expect(toStatsRows(makeIntervals().intervals, ['gas'])[0]!.clean).toBeNull();
  });

  it('counts a source that is missing as nothing, and no source as no data', () => {
    const rows = toStatsRows(makeIntervals().intervals, ['wind', 'coal']);

    expect(rows[0]).toMatchObject({ wind: 10, coal: null, total: 10 });
    expect(toStatsRows(makeIntervals().intervals, ['coal'])[0]!.total).toBeNull();
  });

  it('never lets the sum of the rounded shares pass 100', () => {
    // 33.4 + 33.4 + 33.3 = 100.1 once each share is rounded on its own.
    const interval = makeInterval('2026-07-01T10:00:00.000Z', '2026-07-01', { wind: 33.4, solar: 33.4 });
    interval.fuels = [
      { fuel: 'wind', perc: 33.4, shareOfClean: 50 },
      { fuel: 'solar', perc: 33.4, shareOfClean: 50.1 },
      { fuel: 'gas', perc: 33.3 },
    ];

    const [row] = toStatsRows([interval], ['wind', 'solar', 'gas']);

    expect(row!.total).toBe(100);
    expect(row!.clean).toBe(100);
  });

  it('inserts an empty row where slots are missing', () => {
    const rows = toStatsRows(
      [
        makeInterval('2026-12-05T00:00:00.000Z', '2026-12-05'),
        makeInterval('2026-12-05T02:00:00.000Z', '2026-12-05'),
      ],
      ['wind'],
    );

    expect(rows).toHaveLength(3);
    expect(rows[1]).toMatchObject({ total: null, clean: null });
  });

  it('turns rows into the points the summary is made from', () => {
    const rows = toStatsRows(makeIntervals().intervals, ['wind', 'gas']);

    expect(toCombinedPoints(rows).map((point) => point.perc)).toEqual([100, 100, 90]);
  });
});
