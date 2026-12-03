import { describe, expect, it } from 'vitest';
import { toContextPoints } from '../src/lib/chart';

const HALF_HOUR = 30 * 60_000;

describe('toContextPoints', () => {
  it('converts slot times to milliseconds', () => {
    const points = toContextPoints([{ from: '2026-12-05T00:00:00.000Z', cleanShare: 42 }]);

    expect(points).toEqual([{ t: Date.parse('2026-12-05T00:00:00.000Z'), cleanShare: 42 }]);
  });

  it('keeps consecutive slots untouched', () => {
    const points = toContextPoints([
      { from: '2026-12-05T00:00:00.000Z', cleanShare: 40 },
      { from: '2026-12-05T00:30:00.000Z', cleanShare: 50 },
      { from: '2026-12-05T01:00:00.000Z', cleanShare: 60 },
    ]);

    expect(points.map((point) => point.cleanShare)).toEqual([40, 50, 60]);
  });

  it('inserts a null point where slots are missing so the line breaks', () => {
    const points = toContextPoints([
      { from: '2026-12-05T00:00:00.000Z', cleanShare: 40 },
      { from: '2026-12-05T02:00:00.000Z', cleanShare: 60 },
    ]);

    expect(points).toHaveLength(3);
    expect(points[1]).toEqual({ t: points[0]!.t + HALF_HOUR, cleanShare: null });
    expect(points[2]!.cleanShare).toBe(60);
  });

  it('inserts only one null point for a long gap', () => {
    const points = toContextPoints([
      { from: '2026-12-05T00:00:00.000Z', cleanShare: 40 },
      { from: '2026-12-05T05:00:00.000Z', cleanShare: 60 },
    ]);

    expect(points.filter((point) => point.cleanShare === null)).toHaveLength(1);
  });

  it('handles several separate gaps', () => {
    const points = toContextPoints([
      { from: '2026-12-05T00:00:00.000Z', cleanShare: 10 },
      { from: '2026-12-05T01:00:00.000Z', cleanShare: 20 },
      { from: '2026-12-05T02:00:00.000Z', cleanShare: 30 },
    ]);

    expect(points.map((point) => point.cleanShare)).toEqual([10, null, 20, null, 30]);
  });

  it('returns nothing for an empty context', () => {
    expect(toContextPoints([])).toEqual([]);
  });
});
