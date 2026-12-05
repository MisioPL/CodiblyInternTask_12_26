import { describe, expect, it } from 'vitest';
import {
  formatDateTime,
  formatDayLabel,
  formatPercent,
  formatTime,
  formatWindowRange,
} from '../src/lib/format';

describe('formatDayLabel', () => {
  it('formats a calendar date in Polish', () => {
    const label = formatDayLabel('2026-12-03');

    expect(label).toContain('3');
    expect(label.toLowerCase()).toContain('czw');
  });

  it('does not shift the day around midnight', () => {
    expect(formatDayLabel('2026-01-01')).toContain('1');
    expect(formatDayLabel('2026-12-31')).toContain('31');
  });
});

describe('formatPercent', () => {
  it('uses one decimal place', () => {
    expect(formatPercent(35.9)).toBe('35.9%');
    expect(formatPercent(40)).toBe('40.0%');
    expect(formatPercent(0)).toBe('0.0%');
  });
});

describe('formatTime', () => {
  it('formats the time in London winter time (same as UTC)', () => {
    expect(formatTime('2026-12-05T03:30:00Z')).toBe('03:30');
  });

  it('formats the time in London summer time (UTC + 1)', () => {
    expect(formatTime('2026-07-01T22:30:00Z')).toBe('23:30');
  });

  it('respects an explicit time zone', () => {
    expect(formatTime('2026-12-05T03:30:00Z', 'UTC')).toBe('03:30');
    expect(formatTime('2026-12-05T03:30:00Z', 'Europe/Warsaw')).toBe('04:30');
  });

  it('accepts timestamps in milliseconds', () => {
    expect(formatTime(Date.parse('2026-12-05T03:30:00Z'))).toBe('03:30');
  });

  it('follows the clock change in London', () => {
    expect(formatTime('2026-03-29T00:30:00Z')).toBe('00:30');
    expect(formatTime('2026-03-29T01:30:00Z')).toBe('02:30');
  });

  it('uses 24 hour time without an am/pm marker', () => {
    expect(formatTime('2026-12-05T15:05:00Z')).toBe('15:05');
  });
});

describe('formatDateTime', () => {
  it('includes the day and the time', () => {
    const label = formatDateTime('2026-12-05T03:30:00Z');

    expect(label).toContain('5');
    expect(label).toContain('03:30');
    expect(label.toLowerCase()).toContain('sob');
  });

  it('moves to the next day when the zone is ahead of UTC', () => {
    const label = formatDateTime('2026-12-05T23:30:00Z', 'Europe/Warsaw');

    expect(label).toContain('6');
    expect(label).toContain('00:30');
  });
});

describe('formatWindowRange', () => {
  it('writes the day once when the window stays within one day', () => {
    const range = formatWindowRange('2026-12-05T03:30:00Z', '2026-12-05T06:30:00Z');

    expect(range).toContain('03:30');
    expect(range).toContain('06:30');
    expect(range.match(/sob/gi)).toHaveLength(1);
  });

  it('writes both days when the window crosses midnight', () => {
    const range = formatWindowRange('2026-12-05T23:00:00Z', '2026-12-06T01:00:00Z');

    expect(range).toMatch(/sob/i);
    expect(range).toMatch(/niedz/i);
    expect(range).toContain('23:00');
    expect(range).toContain('01:00');
  });

  it('depends on the zone: a window inside one UTC day can cross midnight in London summer', () => {
    const start = '2026-07-01T22:30:00Z';
    const end = '2026-07-01T23:30:00Z';

    expect(formatWindowRange(start, end, 'UTC').match(/śr|czw/gi)).toHaveLength(1);
    expect(formatWindowRange(start, end, 'Europe/London').match(/śr|czw/gi)).toHaveLength(2);
  });
});

describe('times across clock changes and unusual zones', () => {
  it('skips the hour that does not exist when London clocks go forward', () => {
    expect(formatTime('2027-03-28T00:30:00Z', 'Europe/London')).toBe('00:30');
    expect(formatTime('2027-03-28T01:00:00Z', 'Europe/London')).toBe('02:00');
  });

  it('shows the repeated hour twice when London clocks go back', () => {
    expect(formatTime('2026-10-25T00:30:00Z', 'Europe/London')).toBe('01:30');
    expect(formatTime('2026-10-25T01:30:00Z', 'Europe/London')).toBe('01:30');
    expect(formatTime('2026-10-25T02:00:00Z', 'Europe/London')).toBe('02:00');
  });

  it('is one hour apart from UTC only in summer, in both directions of the change', () => {
    const offset = (instant: string) =>
      Number(formatTime(instant, 'Europe/London').slice(0, 2)) -
      Number(formatTime(instant, 'UTC').slice(0, 2));

    expect(offset('2026-03-28T12:00:00Z')).toBe(0);
    expect(offset('2026-03-30T12:00:00Z')).toBe(1);
    expect(offset('2026-10-24T12:00:00Z')).toBe(1);
    expect(offset('2026-10-26T12:00:00Z')).toBe(0);
  });

  it('shows zones with a half-hour or a 45-minute offset', () => {
    expect(formatTime('2026-12-05T04:30:00Z', 'Asia/Kolkata')).toBe('10:00');
    expect(formatTime('2026-12-05T04:15:00Z', 'Asia/Kathmandu')).toBe('10:00');
  });

  it('shows the same instant on three different clocks', () => {
    const instant = '2026-07-01T09:30:00Z';

    expect(formatTime(instant, 'UTC')).toBe('09:30');
    expect(formatTime(instant, 'Europe/London')).toBe('10:30');
    expect(formatTime(instant, 'Europe/Warsaw')).toBe('11:30');
  });

  it('changes the day of a date and time together with the clock', () => {
    const instant = '2026-12-05T23:30:00Z';

    expect(formatDateTime(instant, 'UTC')).toMatch(/sob/i);
    expect(formatDateTime(instant, 'Europe/Warsaw')).toMatch(/niedz/i);
    expect(formatDateTime(instant, 'America/New_York')).toMatch(/sob/i);
  });

  it('writes a range over the clock change with the clock on each side', () => {
    // 00:30-03:00 UTC on the day London clocks go forward is 00:30-04:00 London time.
    const range = formatWindowRange('2027-03-28T00:30:00Z', '2027-03-28T03:00:00Z', 'Europe/London');

    expect(range).toContain('00:30');
    expect(range).toContain('04:00');
  });
});

describe('names of days and months follow the locale', () => {
  it('writes a day label in Polish by default and in English on request', () => {
    expect(formatDayLabel('2026-12-05')).toMatch(/sob/i);
    expect(formatDayLabel('2026-12-05', 'en-GB')).toMatch(/Sat/);
    expect(formatDayLabel('2026-12-05', 'en-GB')).toMatch(/Dec/);
  });

  it('writes a date and time in English on request, with the same clock', () => {
    const polish = formatDateTime('2026-07-01T09:30:00Z', 'Europe/London');
    const english = formatDateTime('2026-07-01T09:30:00Z', 'Europe/London', 'en-GB');

    expect(polish).toContain('10:30');
    expect(english).toContain('10:30');
    expect(english).toMatch(/Wed/);
    expect(polish).not.toBe(english);
  });

  it('passes the locale through a window range', () => {
    const range = formatWindowRange('2026-07-01T09:00:00Z', '2026-07-01T12:00:00Z', 'UTC', 'en-GB');

    expect(range).toMatch(/Wed/);
    expect(range).toContain('09:00');
    expect(range).toContain('12:00');
  });
});
