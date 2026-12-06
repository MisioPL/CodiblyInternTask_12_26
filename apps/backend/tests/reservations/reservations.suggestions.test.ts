import { describe, expect, it } from 'vitest';
import { findNearestFreeStart } from '../../src/modules/reservations/reservations.suggestions.js';

const at = (hour: number, day = 10) => new Date(Date.UTC(2026, 11, day, hour));
const busy = (from: number, to: number, day = 10) => ({ startsAt: at(from, day), endsAt: at(to, day) });
const NOW = new Date('2026-12-03T10:00:00Z');

const nearest = (
  intervals: ReturnType<typeof busy>[],
  start: Date,
  hours: number,
  now = NOW,
  horizon?: number,
) => findNearestFreeStart(intervals, start, hours, now, horizon)?.toISOString() ?? null;

describe('findNearestFreeStart', () => {
  it('suggests the earlier slot when it is as close as the later one', () => {
    // Requested 10-12 is taken: 8-10 and 12-14 are both 2 h away.
    expect(nearest([busy(10, 12)], at(10), 2)).toBe(at(8).toISOString());
  });

  it('suggests a later slot when it is closer', () => {
    // Earlier fits only from 06:00 (4 h away), later from 12:00 (2 h away).
    expect(nearest([busy(8, 12)], at(10), 2)).toBe(at(12).toISOString());
  });

  it('prefers the earlier slot at exactly the same distance', () => {
    // Busy 10-16 around a request at 12: free at 08:00 and at 16:00, both 4 h away.
    expect(nearest([busy(10, 16)], at(12), 2)).toBe(at(8).toISOString());
  });

  it('picks the closer side when the distances differ', () => {
    // Earlier needs 8 h of walking back, later only 6 h forward.
    expect(nearest([busy(4, 12), busy(12, 16)], at(10), 2)).toBe(at(16).toISOString());
  });

  it('lets a slot touch other reservations without overlapping them', () => {
    expect(nearest([busy(8, 12), busy(14, 16)], at(10), 2)).toBe(at(12).toISOString());
  });

  it('needs a gap long enough for the whole slot', () => {
    // The gap 12-13 is too short for 2 h, so the next fit starts at 14:00.
    expect(nearest([busy(4, 12), busy(13, 14)], at(10), 2)).toBe(at(14).toISOString());
  });

  it('fits a longer slot in a gap that is exactly long enough', () => {
    expect(nearest([busy(6, 12), busy(15, 18)], at(10), 3)).toBe(at(12).toISOString());
  });

  it('never suggests a start in the past', () => {
    const now = new Date('2026-12-10T09:30:00Z');

    // 08:00 would be the closest but is already over, so the next one is 12:00.
    expect(nearest([busy(10, 12)], at(10), 2, now)).toBe(at(12).toISOString());
  });

  it('never suggests a start after the latest allowed one', () => {
    // 12:00 would be the closest, but nothing may start after 10:00.
    expect(findNearestFreeStart([busy(8, 12)], at(10), 2, NOW, 48, at(10))?.toISOString()).toBe(
      at(6).toISOString(),
    );
  });

  it('allows a start exactly at the latest allowed one', () => {
    expect(findNearestFreeStart([busy(8, 10)], at(9), 2, NOW, 48, at(10))?.toISOString()).toBe(
      at(10).toISOString(),
    );
  });

  it('returns null when only starts after the limit are free', () => {
    expect(findNearestFreeStart([busy(0, 24, 10)], at(12), 2, NOW, 6, at(14))).toBeNull();
  });

  it('does not suggest a start exactly now', () => {
    expect(nearest([busy(10, 12)], at(10), 1, at(9))).toBe(at(12).toISOString());
  });

  it('ignores reservations that are far away', () => {
    expect(nearest([busy(10, 12), busy(10, 12, 20)], at(10), 2)).toBe(at(8).toISOString());
  });

  it('crosses midnight to find a free slot', () => {
    // The whole of day 10 is taken: the closest free start is midnight into day 11.
    expect(nearest([busy(0, 24, 10)], at(12), 2)).toBe(at(0, 11).toISOString());
  });

  it('returns null when everything within the horizon is taken', () => {
    const intervals = [busy(0, 24, 11), busy(0, 24, 12), busy(0, 24, 13)];

    expect(nearest(intervals, at(12, 12), 2, NOW, 24)).toBeNull();
  });

  it('respects the horizon', () => {
    const intervals = [busy(8, 18)];

    expect(nearest(intervals, at(12), 2, NOW, 2)).toBeNull();
    // 06:00 and 18:00 are both 6 h away, the earlier one wins.
    expect(nearest(intervals, at(12), 2, NOW, 6)).toBe(at(6).toISOString());
  });

  describe('half-hour starts', () => {
    const minute = (minutes: number) => new Date(at(0).getTime() + minutes * 60_000);
    const between = (fromMinute: number, toMinute: number) => ({
      startsAt: minute(fromMinute),
      endsAt: minute(toMinute),
    });

    it('suggests a start on the half hour when that is the closest free one', () => {
      // Busy 08:00-11:30; asking for 10:00-11:00. Later fits from 11:30 (1.5 h), earlier only
      // from 07:00 (3 h).
      expect(findNearestFreeStart([between(8 * 60, 11 * 60 + 30)], at(10), 1, NOW)?.toISOString()).toBe(
        minute(11 * 60 + 30).toISOString(),
      );
    });

    it('does not fit a slot into a gap that ends on the half hour when it is too short', () => {
      // The gap 12:00-13:30 is only 1.5 h long, so a 2 h slot goes before 08:00 instead.
      const busy = [between(8 * 60, 12 * 60), between(13 * 60 + 30, 18 * 60)];

      expect(findNearestFreeStart(busy, at(11), 2, NOW)?.toISOString()).toBe(at(6).toISOString());
    });

    it('fits a 1 h slot into the same gap on either half hour', () => {
      const busy = [between(8 * 60, 12 * 60), between(13 * 60 + 30, 18 * 60)];

      expect(findNearestFreeStart(busy, at(11), 1, NOW)?.toISOString()).toBe(at(12).toISOString());
    });

    it('works from a requested start that is itself on the half hour', () => {
      // Asking for 10:30-12:30 with 10:00-12:00 taken: 12:00 is the first free start (1.5 h later),
      // while 08:00 is 2.5 h earlier.
      const busy = [between(10 * 60, 12 * 60)];

      expect(findNearestFreeStart(busy, minute(10 * 60 + 30), 2, NOW)?.toISOString()).toBe(
        at(12).toISOString(),
      );
    });

    it('does not suggest a start after the latest allowed one, also on the half hour', () => {
      const latest = minute(10 * 60 + 30);

      expect(
        findNearestFreeStart([between(8 * 60, 11 * 60)], at(10), 1, NOW, 48, latest)?.toISOString(),
      ).toBe(at(7).toISOString());
    });
  });

  it('works with no reservations at all', () => {
    // The closest start is half an hour earlier.
    expect(nearest([], at(10), 2)).toBe(new Date(at(9).getTime() + 30 * 60_000).toISOString());
  });

  it('moves forward when the slot before is not in the future', () => {
    expect(nearest([], at(10), 2, at(10))).toBe(new Date(at(10).getTime() + 30 * 60_000).toISOString());
  });
});
