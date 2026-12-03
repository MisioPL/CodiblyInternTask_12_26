import { describe, expect, it } from 'vitest';
import { formatDayLabel, formatPercent } from '../src/lib/format';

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
