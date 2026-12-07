import { describe, expect, it } from 'vitest';
import {
  clashes,
  alignedTicks,
  centeredRange,
  dayRange,
  hourTicks,
  nowMarker,
  placement,
  shiftDate,
} from '../src/features/reservations/gantt';

const hours = (range: { from: Date; to: Date }) => (range.to.getTime() - range.from.getTime()) / 3_600_000;

describe('shiftDate', () => {
  it('moves across months and years', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDate('2028-02-28', 1)).toBe('2028-02-29');
  });
});

describe('dayRange', () => {
  it('starts at local midnight, which is an hour earlier in UTC in summer', () => {
    const range = dayRange('2026-07-01', 'Europe/London')!;

    expect(range.from.toISOString()).toBe('2026-06-30T23:00:00.000Z');
    expect(range.to.toISOString()).toBe('2026-07-01T23:00:00.000Z');
  });

  it('is the same as UTC in winter London', () => {
    const range = dayRange('2026-12-05', 'Europe/London')!;

    expect(range.from.toISOString()).toBe('2026-12-05T00:00:00.000Z');
    expect(hours(range)).toBe(24);
  });

  it('is 23 hours long when the clocks go forward and 25 when they go back', () => {
    expect(hours(dayRange('2027-03-28', 'Europe/London')!)).toBe(23);
    expect(hours(dayRange('2026-10-25', 'Europe/London')!)).toBe(25);
  });

  it('follows the chosen zone', () => {
    expect(dayRange('2026-12-05', 'UTC')!.from.toISOString()).toBe('2026-12-05T00:00:00.000Z');
    expect(dayRange('2026-12-05', 'Asia/Tokyo')!.from.toISOString()).toBe('2026-12-04T15:00:00.000Z');
  });
});

describe('placement', () => {
  const range = dayRange('2026-12-05', 'UTC')!;

  it('gives the position and width as a share of the day', () => {
    expect(placement('2026-12-05T06:00:00Z', '2026-12-05T09:00:00Z', range)).toEqual({
      left: 25,
      width: 12.5,
    });
  });

  it('cuts a reservation at the edges of the day', () => {
    expect(placement('2026-12-04T22:00:00Z', '2026-12-05T02:00:00Z', range)).toEqual({
      left: 0,
      width: (2 / 24) * 100,
    });
    const late = placement('2026-12-05T22:00:00Z', '2026-12-06T03:00:00Z', range)!;
    expect(late.left + late.width).toBeCloseTo(100);
  });

  it('is null for a reservation on another day, even one that ends at midnight', () => {
    expect(placement('2026-12-04T10:00:00Z', '2026-12-04T12:00:00Z', range)).toBeNull();
    expect(placement('2026-12-04T22:00:00Z', '2026-12-05T00:00:00Z', range)).toBeNull();
    expect(placement('2026-12-06T00:00:00Z', '2026-12-06T02:00:00Z', range)).toBeNull();
  });

  it('measures the day by its real length when the clocks change', () => {
    const short = dayRange('2027-03-28', 'Europe/London')!;

    // 02:00-03:00 UTC is 03:00-04:00 BST: hour 2 of a 23 hour day.
    const place = placement('2027-03-28T02:00:00Z', '2027-03-28T03:00:00Z', short)!;
    expect(place.left).toBeCloseTo((2 / 23) * 100);
    expect(place.width).toBeCloseTo((1 / 23) * 100);
  });
});

describe('hourTicks', () => {
  it('labels every third hour with the wall clock', () => {
    const ticks = hourTicks(dayRange('2026-07-01', 'Europe/London')!, 'Europe/London');

    expect(ticks.map((tick) => tick.label)).toEqual([
      '00:00',
      '03:00',
      '06:00',
      '09:00',
      '12:00',
      '15:00',
      '18:00',
      '21:00',
    ]);
    expect(ticks[1]!.left).toBeCloseTo(12.5);
  });

  it('counts elapsed hours, so the labels jump over the missing hour when the clocks go forward', () => {
    const labels = hourTicks(dayRange('2027-03-28', 'Europe/London')!, 'Europe/London').map(
      (tick) => tick.label,
    );

    // The third elapsed hour is 04:00 on the wall clock, because 01:00-02:00 does not exist.
    expect(labels.slice(0, 3)).toEqual(['00:00', '04:00', '07:00']);
    expect(labels).toHaveLength(8);
  });
});

describe('nowMarker', () => {
  const range = dayRange('2026-12-05', 'UTC')!;

  it('places now on the day', () => {
    expect(nowMarker(new Date('2026-12-05T12:00:00Z'), range)).toBe(50);
  });

  it('is null outside the day, and the end of the day is not part of it', () => {
    expect(nowMarker(new Date('2026-12-04T23:59:00Z'), range)).toBeNull();
    expect(nowMarker(new Date('2026-12-06T00:00:00Z'), range)).toBeNull();
  });
});

describe('clashes', () => {
  const draft = { start: '2026-12-06T10:00:00.000Z', end: '2026-12-06T12:00:00.000Z' };

  it('gives the part of the draft that lies inside each taken time', () => {
    expect(
      clashes(draft, [
        { start: '2026-12-06T09:00:00.000Z', end: '2026-12-06T10:30:00.000Z' },
        { start: '2026-12-06T11:30:00.000Z', end: '2026-12-06T13:00:00.000Z' },
      ]),
    ).toEqual([
      { start: '2026-12-06T10:00:00.000Z', end: '2026-12-06T10:30:00.000Z' },
      { start: '2026-12-06T11:30:00.000Z', end: '2026-12-06T12:00:00.000Z' },
    ]);
  });

  it('is empty when the times only touch or do not meet', () => {
    expect(
      clashes(draft, [
        { start: '2026-12-06T08:00:00.000Z', end: '2026-12-06T10:00:00.000Z' },
        { start: '2026-12-06T12:00:00.000Z', end: '2026-12-06T14:00:00.000Z' },
      ]),
    ).toEqual([]);
  });

  it('gives the whole draft when it lies inside a taken time', () => {
    expect(clashes(draft, [{ start: '2026-12-06T00:00:00.000Z', end: '2026-12-07T00:00:00.000Z' }])).toEqual([
      draft,
    ]);
  });
});

describe('centeredRange', () => {
  it('has the same time before the middle as after it, 24 hours in all', () => {
    const range = centeredRange(new Date('2026-12-05T10:30:00.000Z'));

    expect(range.from.toISOString()).toBe('2026-12-04T22:30:00.000Z');
    expect(range.to.toISOString()).toBe('2026-12-05T22:30:00.000Z');
  });

  it('takes the number of hours it covers', () => {
    const range = centeredRange(Date.parse('2026-12-05T10:00:00.000Z'), 6);

    expect(range.from.toISOString()).toBe('2026-12-05T07:00:00.000Z');
    expect(range.to.toISOString()).toBe('2026-12-05T13:00:00.000Z');
  });
});

describe('alignedTicks', () => {
  it('puts a label on every full third hour of the wall clock, not at the edge of the range', () => {
    const range = centeredRange(new Date('2026-12-05T10:30:00.000Z'));

    const ticks = alignedTicks(range, 'UTC');

    expect(ticks.map((tick) => tick.label)).toEqual([
      '00:00',
      '03:00',
      '06:00',
      '09:00',
      '12:00',
      '15:00',
      '18:00',
      '21:00',
    ]);
    // The range starts at 22:30, so 00:00 is 1.5 hours (of 24) in; 10:30 is the middle.
    expect(ticks[0]!.left).toBeCloseTo((1.5 / 24) * 100);
    expect(ticks.find((tick) => tick.label === '09:00')!.left).toBeLessThan(50);
    expect(ticks.find((tick) => tick.label === '12:00')!.left).toBeGreaterThan(50);
  });

  it('follows the wall clock of the zone', () => {
    const range = centeredRange(new Date('2026-07-01T10:30:00.000Z'));

    const labels = alignedTicks(range, 'Europe/London').map((tick) => tick.label);

    expect(labels).toContain('12:00');
    expect(labels).not.toContain('11:00');
  });
});
