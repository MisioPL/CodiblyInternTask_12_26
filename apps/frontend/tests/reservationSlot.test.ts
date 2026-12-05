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
    const result = resolveSlot('2026-07-02', 10, 3, LONDON, NOW);

    expect(result).toEqual({
      slot: { start: new Date('2026-07-02T09:00:00.000Z'), end: new Date('2026-07-02T12:00:00.000Z') },
    });
  });

  it('rejects a start in the past or exactly now', () => {
    expect(resolveSlot('2026-07-01', 9, 2, LONDON, NOW)).toEqual({ problem: 'IN_PAST' });
    expect(resolveSlot('2026-07-01', 13, 2, LONDON, NOW)).toEqual({ problem: 'IN_PAST' });
    expect(resolveSlot('2026-07-01', 14, 2, LONDON, NOW)).toHaveProperty('slot');
  });

  it('allows a start exactly 31 days ahead and rejects a later one', () => {
    // NOW is 2026-07-01 12:00 UTC; 31 days later is 2026-08-01 12:00 UTC = 13:00 London.
    expect(resolveSlot('2026-08-01', 13, 2, LONDON, NOW)).toHaveProperty('slot');
    expect(resolveSlot('2026-08-01', 14, 2, LONDON, NOW)).toEqual({ problem: 'TOO_FAR' });
    expect(resolveSlot('2027-01-01', 10, 2, LONDON, NOW)).toEqual({ problem: 'TOO_FAR' });
  });

  it('rejects the hour that does not exist on a clock-change day', () => {
    // Close enough to the dates to stay within the 31-day limit.
    const now = new Date('2026-10-20T12:00:00.000Z');
    expect(resolveSlot('2026-10-25', 1, 2, LONDON, now)).toHaveProperty('slot');
    const spring = new Date('2027-03-20T12:00:00.000Z');
    expect(resolveSlot('2027-03-28', 1, 2, LONDON, spring)).toEqual({ problem: 'INVALID_HOUR' });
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
    expect(suggestionToFields(suggestion, LONDON)).toEqual({ chargerId: 'c2', date: '2026-07-03', hour: 0 });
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
  it('uses a full-hour start as it is', () => {
    expect(prefillFromWindow({ start: '2026-12-05T04:00:00.000Z' }, 3, LONDON, 1)).toEqual({
      id: 1,
      date: '2026-12-05',
      hour: 4,
      hours: 3,
      rounded: false,
    });
  });

  it('moves a half-hour start to the next full hour', () => {
    expect(prefillFromWindow({ start: '2026-12-05T03:30:00.000Z' }, 2, LONDON, 7)).toEqual({
      id: 7,
      date: '2026-12-05',
      hour: 4,
      hours: 2,
      rounded: true,
    });
  });

  it('can roll over to the next day', () => {
    const prefill = prefillFromWindow({ start: '2026-12-05T23:30:00.000Z' }, 1, LONDON, 1);
    expect(prefill).toMatchObject({ date: '2026-12-06', hour: 0, rounded: true });
  });

  it('reads the date and hour in the given zone', () => {
    const prefill = prefillFromWindow({ start: '2026-07-01T09:00:00.000Z' }, 4, LONDON, 1);
    expect(prefill).toMatchObject({ date: '2026-07-01', hour: 10, hours: 4, rounded: false });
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
