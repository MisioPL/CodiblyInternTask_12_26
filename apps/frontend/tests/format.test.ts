import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDateTime,
  formatDayLabel,
  formatPercent,
  formatTime,
  formatWindowRange,
} from '../src/lib/format';

describe('formatDate', () => {
  it('writes day, month and two digits of the year with dots', () => {
    expect(formatDate('2026-12-05T12:00:00Z', 'UTC')).toBe('05.12.26');
    expect(formatDate('2027-01-09T12:00:00Z', 'UTC')).toBe('09.01.27');
  });

  it('is never in the American order, whatever the date', () => {
    // 03.04 is the 3rd of April here, not the 4th of March.
    expect(formatDate('2026-04-03T12:00:00Z', 'UTC')).toBe('03.04.26');
  });

  it('uses the day of the chosen zone', () => {
    expect(formatDate('2026-12-05T23:30:00Z', 'UTC')).toBe('05.12.26');
    expect(formatDate('2026-12-05T23:30:00Z', 'Europe/Warsaw')).toBe('06.12.26');
  });
});

describe('formatDayLabel', () => {
  it('writes the weekday and the date of a calendar day', () => {
    expect(formatDayLabel('2026-12-03')).toBe('czw. 03.12.26');
  });

  it('does not shift the day around midnight', () => {
    expect(formatDayLabel('2026-01-01')).toContain('01.01.26');
    expect(formatDayLabel('2026-12-31')).toContain('31.12.26');
  });

  it('names the weekday in the chosen language but writes the date the same way', () => {
    expect(formatDayLabel('2026-12-05', 'pl-PL')).toBe('sob. 05.12.26');
    expect(formatDayLabel('2026-12-05', 'en-GB')).toBe('Sat 05.12.26');
  });
});

describe('formatPercent', () => {
  it('uses one decimal place, with a comma in Polish', () => {
    expect(formatPercent(35.9)).toBe('35,9%');
    expect(formatPercent(40)).toBe('40,0%');
    expect(formatPercent(0)).toBe('0,0%');
  });

  it('uses a point in English', () => {
    expect(formatPercent(35.9, 'en')).toBe('35.9%');
    expect(formatPercent(40, 'en')).toBe('40.0%');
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
  it('writes the date and the time', () => {
    expect(formatDateTime('2026-12-05T03:30:00Z', 'UTC')).toBe('05.12.26, 03:30');
  });

  it('moves to the next day when the zone is ahead of UTC', () => {
    expect(formatDateTime('2026-12-05T23:30:00Z', 'Europe/Warsaw')).toBe('06.12.26, 00:30');
  });

  it('is the same in every language', () => {
    expect(formatDateTime('2026-07-01T09:30:00Z', 'Europe/London')).toBe('01.07.26, 10:30');
  });
});

describe('formatWindowRange', () => {
  it('writes the day once when the window stays within one day', () => {
    expect(formatWindowRange('2026-12-05T03:30:00Z', '2026-12-05T06:30:00Z', 'UTC')).toBe(
      '05.12.26, 03:30 – 06:30',
    );
  });

  it('writes both days when the window crosses midnight', () => {
    expect(formatWindowRange('2026-12-05T23:00:00Z', '2026-12-06T01:00:00Z', 'UTC')).toBe(
      '05.12.26, 23:00 – 06.12.26, 01:00',
    );
  });

  it('depends on the zone: a window inside one UTC day can cross midnight in London summer', () => {
    const start = '2026-07-01T22:30:00Z';
    const end = '2026-07-01T23:30:00Z';

    expect(formatWindowRange(start, end, 'UTC')).toBe('01.07.26, 22:30 – 23:30');
    expect(formatWindowRange(start, end, 'Europe/London')).toBe('01.07.26, 23:30 – 02.07.26, 00:30');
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

    expect(formatDateTime(instant, 'UTC')).toBe('05.12.26, 23:30');
    expect(formatDateTime(instant, 'Europe/Warsaw')).toBe('06.12.26, 00:30');
    expect(formatDateTime(instant, 'America/New_York')).toBe('05.12.26, 18:30');
  });

  it('writes a range over the clock change with the clock on each side', () => {
    // 00:30-03:00 UTC on the day London clocks go forward is 00:30-04:00 London time.
    const range = formatWindowRange('2027-03-28T00:30:00Z', '2027-03-28T03:00:00Z', 'Europe/London');

    expect(range).toContain('00:30');
    expect(range).toContain('04:00');
  });
});
