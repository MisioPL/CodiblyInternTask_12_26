import { describe, expect, it } from 'vitest';
import {
  EARLIEST_VIEW_DATE,
  clampDate,
  isPastDay,
  validRangeFor,
  viewLimits,
} from '../src/features/reservations/viewRange';

describe('viewLimits', () => {
  it('goes back to 30.11.26 and forward as far as a reservation can start', () => {
    const limits = viewLimits(new Date('2026-12-05T12:00:00Z'), 'UTC');

    expect(limits).toEqual({ min: '2026-11-30', max: '2027-01-05' });
    expect(EARLIEST_VIEW_DATE).toBe('2026-11-30');
  });

  it('counts today in the zone in use', () => {
    // 23:30 UTC on the 5th is already the 6th in Warsaw.
    expect(viewLimits(new Date('2026-12-05T23:30:00Z'), 'Europe/Warsaw').max).toBe('2027-01-06');
    expect(viewLimits(new Date('2026-12-05T23:30:00Z'), 'UTC').max).toBe('2027-01-05');
  });

  it('counts across the end of a month and a year', () => {
    expect(viewLimits(new Date('2026-12-31T12:00:00Z'), 'UTC').max).toBe('2027-01-31');
  });
});

describe('clampDate', () => {
  const limits = { min: '2026-11-30', max: '2027-01-05' };

  it('leaves a date inside the limits as it is', () => {
    expect(clampDate('2026-12-05', limits)).toBe('2026-12-05');
    expect(clampDate('2026-11-30', limits)).toBe('2026-11-30');
    expect(clampDate('2027-01-05', limits)).toBe('2027-01-05');
  });

  it('moves a date outside the limits to the nearest one', () => {
    expect(clampDate('2026-01-01', limits)).toBe('2026-11-30');
    expect(clampDate('2028-01-01', limits)).toBe('2027-01-05');
  });
});

describe('isPastDay', () => {
  const now = new Date('2026-12-05T12:00:00Z');

  it('is true only for days before today', () => {
    expect(isPastDay('2026-12-04', now, 'UTC')).toBe(true);
    expect(isPastDay('2026-12-05', now, 'UTC')).toBe(false);
    expect(isPastDay('2026-12-06', now, 'UTC')).toBe(false);
  });

  it('depends on the zone: after midnight in Warsaw it is the next day there', () => {
    const late = new Date('2026-12-05T23:30:00Z');

    expect(isPastDay('2026-12-05', late, 'UTC')).toBe(false);
    expect(isPastDay('2026-12-05', late, 'Europe/Warsaw')).toBe(true);
  });
});

describe('validRangeFor', () => {
  it('ends on the first day that is not allowed', () => {
    expect(validRangeFor({ min: '2026-11-30', max: '2027-01-05' })).toEqual({
      start: '2026-11-30',
      end: '2027-01-06',
    });
  });

  it('gives the same object for the same limits, so the calendar is not rebuilt', () => {
    const limits = { min: '2026-11-30', max: '2027-01-05' };

    expect(validRangeFor(limits)).toBe(validRangeFor({ ...limits }));
    expect(validRangeFor({ min: '2026-11-30', max: '2027-01-06' })).not.toBe(validRangeFor(limits));
  });
});
