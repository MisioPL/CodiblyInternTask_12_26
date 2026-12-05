import { describe, expect, it } from 'vitest';
import {
  addHours,
  dateInZone,
  formatUtcOffset,
  hourInZone,
  minuteOfDayInZone,
  zonedToUtc,
} from '../src/lib/timeZone';

const LONDON = 'Europe/London';

describe('zonedToUtc', () => {
  it('uses UTC in winter', () => {
    expect(zonedToUtc('2026-12-05', 10, LONDON)?.toISOString()).toBe('2026-12-05T10:00:00.000Z');
  });

  it('subtracts the summer offset', () => {
    expect(zonedToUtc('2026-07-01', 10, LONDON)?.toISOString()).toBe('2026-07-01T09:00:00.000Z');
  });

  it('works for zones east of UTC and across midnight', () => {
    expect(zonedToUtc('2026-12-05', 0, 'Europe/Warsaw')?.toISOString()).toBe('2026-12-04T23:00:00.000Z');
  });

  it('returns null for the hour skipped when clocks go forward', () => {
    expect(zonedToUtc('2026-03-29', 1, LONDON)).toBeNull();
    expect(zonedToUtc('2026-03-29', 0, LONDON)?.toISOString()).toBe('2026-03-29T00:00:00.000Z');
    expect(zonedToUtc('2026-03-29', 2, LONDON)?.toISOString()).toBe('2026-03-29T01:00:00.000Z');
  });

  it('resolves the repeated hour when clocks go back to one of its two instants', () => {
    // 01:00 happens twice on 2026-10-25 in London (00:00Z and 01:00Z); the result is deterministic.
    expect(zonedToUtc('2026-10-25', 1, LONDON)?.toISOString()).toBe('2026-10-25T01:00:00.000Z');
    expect(zonedToUtc('2026-10-25', 2, LONDON)?.toISOString()).toBe('2026-10-25T02:00:00.000Z');
  });

  it('returns null for a malformed date', () => {
    expect(zonedToUtc('', 10, LONDON)).toBeNull();
    expect(zonedToUtc('nonsense', 10, LONDON)).toBeNull();
  });
});

describe('zonedToUtc with minutes', () => {
  it('adds the minutes to the wall clock', () => {
    expect(zonedToUtc('2026-12-05', 10, LONDON, 30)?.toISOString()).toBe('2026-12-05T10:30:00.000Z');
    expect(zonedToUtc('2026-07-01', 10, LONDON, 30)?.toISOString()).toBe('2026-07-01T09:30:00.000Z');
  });

  it('keeps working in a zone with a half-hour offset', () => {
    expect(zonedToUtc('2026-12-05', 10, 'Asia/Kolkata', 0)?.toISOString()).toBe('2026-12-05T04:30:00.000Z');
    expect(zonedToUtc('2026-12-05', 10, 'Asia/Kolkata', 30)?.toISOString()).toBe('2026-12-05T05:00:00.000Z');
  });

  it('returns null for a half hour inside the skipped hour', () => {
    expect(zonedToUtc('2026-03-29', 1, LONDON, 30)).toBeNull();
    expect(zonedToUtc('2026-03-29', 2, LONDON, 30)?.toISOString()).toBe('2026-03-29T01:30:00.000Z');
  });

  it('defaults to the full hour', () => {
    expect(zonedToUtc('2026-12-05', 10, LONDON)?.toISOString()).toBe('2026-12-05T10:00:00.000Z');
  });
});

describe('minuteOfDayInZone', () => {
  it('counts minutes since midnight on the zone clock', () => {
    expect(minuteOfDayInZone('2026-12-05T10:30:00.000Z', LONDON)).toBe(630);
    expect(minuteOfDayInZone('2026-07-01T23:30:00.000Z', LONDON)).toBe(30);
    expect(minuteOfDayInZone('2026-12-05T00:00:00.000Z', LONDON)).toBe(0);
  });

  it('includes the minutes of half-hour zones', () => {
    expect(minuteOfDayInZone('2026-12-05T04:30:00.000Z', 'Asia/Kolkata')).toBe(10 * 60);
    expect(minuteOfDayInZone('2026-12-05T04:00:00.000Z', 'Asia/Kolkata')).toBe(9 * 60 + 30);
  });

  it('round-trips with zonedToUtc', () => {
    const start = zonedToUtc('2026-07-02', 17, LONDON, 30)!;
    expect(minuteOfDayInZone(start, LONDON)).toBe(17 * 60 + 30);
    expect(dateInZone(start, LONDON)).toBe('2026-07-02');
  });
});

describe('dateInZone and hourInZone', () => {
  it('read the wall clock of the zone', () => {
    const instant = '2026-07-01T23:30:00.000Z';
    expect(dateInZone(instant, LONDON)).toBe('2026-07-02');
    expect(hourInZone(instant, LONDON)).toBe(0);
    expect(dateInZone(instant, 'UTC')).toBe('2026-07-01');
    expect(hourInZone(instant, 'UTC')).toBe(23);
  });

  it('round-trip with zonedToUtc', () => {
    const start = zonedToUtc('2026-07-02', 17, LONDON)!;
    expect(dateInZone(start, LONDON)).toBe('2026-07-02');
    expect(hourInZone(start, LONDON)).toBe(17);
  });
});

describe('addHours', () => {
  it('adds whole hours without touching the original', () => {
    const start = new Date('2026-12-05T10:00:00.000Z');
    expect(addHours(start, 3).toISOString()).toBe('2026-12-05T13:00:00.000Z');
    expect(start.toISOString()).toBe('2026-12-05T10:00:00.000Z');
  });
});

describe('formatUtcOffset', () => {
  const winter = new Date('2026-12-05T12:00:00Z');
  const summer = new Date('2026-07-01T12:00:00Z');

  it('is +0 for UTC and for London in winter, and +1 for London in summer', () => {
    expect(formatUtcOffset('UTC', winter)).toBe('+0');
    expect(formatUtcOffset('Europe/London', winter)).toBe('+0');
    expect(formatUtcOffset('Europe/London', summer)).toBe('+1');
  });

  it('is negative west of UTC', () => {
    expect(formatUtcOffset('America/New_York', winter)).toBe('-5');
    expect(formatUtcOffset('America/New_York', summer)).toBe('-4');
  });

  it('shows the minutes of zones that are not on a whole hour', () => {
    expect(formatUtcOffset('Asia/Kolkata', winter)).toBe('+5:30');
    expect(formatUtcOffset('Asia/Kathmandu', winter)).toBe('+5:45');
    expect(formatUtcOffset('America/St_Johns', winter)).toBe('-3:30');
  });

  it('follows the moment the clocks change', () => {
    expect(formatUtcOffset('Europe/London', new Date('2027-03-28T00:59:00Z'))).toBe('+0');
    expect(formatUtcOffset('Europe/London', new Date('2027-03-28T01:00:00Z'))).toBe('+1');
  });

  it('uses the current moment when none is given', () => {
    expect(formatUtcOffset('UTC')).toBe('+0');
  });
});
