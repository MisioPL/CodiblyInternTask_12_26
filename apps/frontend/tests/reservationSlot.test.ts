import { describe, expect, it } from 'vitest';
import type { Suggestion } from '../src/api/types';
import {
  exceedsForecast,
  prefillFromWindow,
  readSuggestions,
  resolveSlot,
  suggestionToFields,
} from '../src/features/reservations/slot';

const LONDON = 'Europe/London';
const NOW = new Date('2026-07-01T12:00:00.000Z');

describe('resolveSlot', () => {
  it('returns the instant range for a future slot', () => {
    const result = resolveSlot('2026-07-02', 600, 3, LONDON, NOW);

    expect(result).toEqual({
      slot: { start: new Date('2026-07-02T09:00:00.000Z'), end: new Date('2026-07-02T12:00:00.000Z') },
    });
  });

  it('resolves a start on the half hour and ends it a whole number of hours later', () => {
    expect(resolveSlot('2026-07-02', 10 * 60 + 30, 2, LONDON, NOW)).toEqual({
      slot: { start: new Date('2026-07-02T09:30:00.000Z'), end: new Date('2026-07-02T11:30:00.000Z') },
    });
  });

  it('treats a half hour just after now as the future and the one before as the past', () => {
    // NOW is 13:00 London time.
    expect(resolveSlot('2026-07-01', 13 * 60 + 30, 1, LONDON, NOW)).toHaveProperty('slot');
    expect(resolveSlot('2026-07-01', 12 * 60 + 30, 1, LONDON, NOW)).toEqual({ problem: 'IN_PAST' });
  });

  it('rejects the skipped half hour on a clock-change day', () => {
    const spring = new Date('2027-03-20T12:00:00.000Z');
    expect(resolveSlot('2027-03-28', 90, 2, LONDON, spring)).toEqual({ problem: 'INVALID_HOUR' });
    expect(resolveSlot('2027-03-28', 150, 2, LONDON, spring)).toHaveProperty('slot');
  });

  it('rejects a start in the past or exactly now', () => {
    expect(resolveSlot('2026-07-01', 540, 2, LONDON, NOW)).toEqual({ problem: 'IN_PAST' });
    expect(resolveSlot('2026-07-01', 780, 2, LONDON, NOW)).toEqual({ problem: 'IN_PAST' });
    expect(resolveSlot('2026-07-01', 840, 2, LONDON, NOW)).toHaveProperty('slot');
  });

  it('allows a start exactly 31 days ahead and rejects a later one', () => {
    // NOW is 2026-07-01 12:00 UTC; 31 days later is 2026-08-01 12:00 UTC = 13:00 London.
    expect(resolveSlot('2026-08-01', 780, 2, LONDON, NOW)).toHaveProperty('slot');
    expect(resolveSlot('2026-08-01', 840, 2, LONDON, NOW)).toEqual({ problem: 'TOO_FAR' });
    expect(resolveSlot('2027-01-01', 600, 2, LONDON, NOW)).toEqual({ problem: 'TOO_FAR' });
  });

  it('rejects the hour that does not exist on a clock-change day', () => {
    // Close enough to the dates to stay within the 31-day limit.
    const now = new Date('2026-10-20T12:00:00.000Z');
    expect(resolveSlot('2026-10-25', 60, 2, LONDON, now)).toHaveProperty('slot');
    const spring = new Date('2027-03-20T12:00:00.000Z');
    expect(resolveSlot('2027-03-28', 60, 2, LONDON, spring)).toEqual({ problem: 'INVALID_HOUR' });
  });
});

const suggestion: Suggestion = {
  kind: 'OTHER_CHARGER',
  chargerId: 'c2',
  charger: { code: 'EV-02', name: 'Dwa', location: 'Leeds' },
  start: '2026-07-02T23:00:00.000Z',
  end: '2026-07-03T01:00:00.000Z',
};

describe('suggestionToFields', () => {
  it('converts the start to the date and hour on the zone clock', () => {
    expect(suggestionToFields(suggestion, LONDON)).toEqual({
      chargerId: 'c2',
      date: '2026-07-03',
      minutes: 0,
    });
  });
});

describe('suggestionToFields on the half hour', () => {
  it('keeps the minutes', () => {
    const half: Suggestion = {
      ...suggestion,
      start: '2026-07-02T09:30:00.000Z',
      end: '2026-07-02T11:30:00.000Z',
    };

    expect(suggestionToFields(half, LONDON)).toEqual({ chargerId: 'c2', date: '2026-07-02', minutes: 630 });
  });
});

describe('readSuggestions', () => {
  it('reads the list from error details', () => {
    expect(readSuggestions({ suggestions: [suggestion] })).toEqual([suggestion]);
  });

  it('returns an empty list for anything else', () => {
    expect(readSuggestions(undefined)).toEqual([]);
    expect(readSuggestions(null)).toEqual([]);
    expect(readSuggestions('text')).toEqual([]);
    expect(readSuggestions({})).toEqual([]);
    expect(readSuggestions({ suggestions: 'x' })).toEqual([]);
  });
});

describe('prefillFromWindow', () => {
  it('keeps a full-hour start as it is', () => {
    expect(prefillFromWindow({ start: '2026-12-05T04:00:00.000Z' }, 3, LONDON, 1)).toEqual({
      id: 1,
      center: '2026-12-05T05:30:00.000Z',
      date: '2026-12-05',
      minutes: 240,
      hours: 3,
    });
  });

  it('keeps a half-hour start as it is', () => {
    expect(prefillFromWindow({ start: '2026-12-05T03:30:00.000Z' }, 2, LONDON, 7)).toEqual({
      id: 7,
      center: '2026-12-05T04:30:00.000Z',
      date: '2026-12-05',
      minutes: 210,
      hours: 2,
    });
  });

  it('keeps a start late in the evening', () => {
    const prefill = prefillFromWindow({ start: '2026-12-05T23:30:00.000Z' }, 1, LONDON, 1);
    expect(prefill).toMatchObject({ date: '2026-12-05', minutes: 23 * 60 + 30 });
  });

  it('reads the date and time in the given zone', () => {
    const prefill = prefillFromWindow({ start: '2026-07-01T09:00:00.000Z' }, 4, LONDON, 1);
    expect(prefill).toMatchObject({ date: '2026-07-01', minutes: 600, hours: 4 });
  });
});

describe('exceedsForecast', () => {
  const end = new Date('2026-12-05T12:00:00.000Z');

  it('is true only when the slot ends after the forecast does', () => {
    expect(exceedsForecast(new Date('2026-12-05T12:00:00.001Z'), end)).toBe(true);
    expect(exceedsForecast(new Date('2026-12-05T12:00:00.000Z'), end)).toBe(false);
    expect(exceedsForecast(new Date('2026-12-05T11:00:00.000Z'), end)).toBe(false);
  });

  it('flags nothing without a forecast to compare with', () => {
    expect(exceedsForecast(new Date('2099-01-01T00:00:00.000Z'), null)).toBe(false);
    expect(exceedsForecast(new Date('2099-01-01T00:00:00.000Z'), undefined)).toBe(false);
  });
});
