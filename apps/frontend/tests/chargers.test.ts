import { describe, expect, it } from 'vitest';
import type { Charger } from '../src/api/types';
import { groupByCity } from '../src/lib/chargers';

const charger = (id: string, city: string): Charger => ({
  id,
  code: id.toUpperCase(),
  name: id,
  location: city,
  city,
});

describe('groupByCity', () => {
  it('puts the chargers of one city together and keeps the order they came in', () => {
    const groups = groupByCity([
      charger('a', 'Edinburgh'),
      charger('b', 'London'),
      charger('c', 'Edinburgh'),
      charger('d', 'London'),
    ]);

    expect([...groups.keys()]).toEqual(['Edinburgh', 'London']);
    expect(groups.get('Edinburgh')?.map((item) => item.id)).toEqual(['a', 'c']);
    expect(groups.get('London')?.map((item) => item.id)).toEqual(['b', 'd']);
  });

  it('gives no groups for no chargers', () => {
    expect(groupByCity([]).size).toBe(0);
  });
});
