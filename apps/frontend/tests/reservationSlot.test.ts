import { describe, expect, it } from 'vitest';
import type { Suggestion } from '../src/api/types';
import { readSuggestions, resolveSlot, suggestionToFields } from '../src/features/reservations/slot';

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

  it('rejects the hour that does not exist on a clock-change day', () => {
    expect(resolveSlot('2026-10-25', 1, 2, LONDON, NOW)).toHaveProperty('slot');
    expect(resolveSlot('2027-03-28', 1, 2, LONDON, NOW)).toEqual({ problem: 'INVALID_HOUR' });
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
