import { describe, expect, it } from 'vitest';
import { addHours, dateInZone, hourInZone, zonedToUtc } from '../src/lib/timeZone';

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
