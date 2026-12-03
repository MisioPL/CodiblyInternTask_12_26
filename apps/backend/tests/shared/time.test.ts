import { describe, expect, it } from 'vitest';
import { addUkDays, ukDateOf, ukDayStart, type UkDate } from '../../src/shared/time.js';

const date = (value: string) => value as UkDate;

describe('ukDateOf', () => {
  it('returns the UTC date in winter', () => {
    expect(ukDateOf(new Date('2026-12-03T23:30:00Z'))).toBe('2026-12-03');
  });

  it('rolls over to the next UK day in summer when UTC is still the previous day', () => {
    expect(ukDateOf(new Date('2026-06-30T23:30:00Z'))).toBe('2026-07-01');
  });
});

describe('addUkDays', () => {
  it('crosses month and year boundaries', () => {
    expect(addUkDays(date('2026-12-31'), 1)).toBe('2027-01-01');
    expect(addUkDays(date('2026-02-27'), 2)).toBe('2026-03-01');
  });

  it('subtracts days', () => {
    expect(addUkDays(date('2026-03-01'), -1)).toBe('2026-02-28');
  });
});

describe('ukDayStart', () => {
  it('starts at 00:00 UTC in winter', () => {
    expect(ukDayStart(date('2026-12-03')).toISOString()).toBe('2026-12-03T00:00:00.000Z');
  });

  it('starts at 23:00 UTC of the previous day in summer', () => {
    expect(ukDayStart(date('2026-07-01')).toISOString()).toBe('2026-06-30T23:00:00.000Z');
  });

  it('handles the day when clocks go forward', () => {
    expect(ukDayStart(date('2026-03-29')).toISOString()).toBe('2026-03-29T00:00:00.000Z');
    expect(ukDayStart(date('2026-03-30')).toISOString()).toBe('2026-03-29T23:00:00.000Z');
  });

  it('handles the day when clocks go back', () => {
    expect(ukDayStart(date('2026-10-25')).toISOString()).toBe('2026-10-24T23:00:00.000Z');
    expect(ukDayStart(date('2026-10-26')).toISOString()).toBe('2026-10-26T00:00:00.000Z');
  });
});
