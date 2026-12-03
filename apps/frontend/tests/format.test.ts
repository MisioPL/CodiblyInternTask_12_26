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
