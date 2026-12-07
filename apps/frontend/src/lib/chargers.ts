import type { Charger } from '../api/types';

// Chargers of one city together, in the order the server sends them.
export function groupByCity(chargers: Charger[]): Map<string, Charger[]> {
  const groups = new Map<string, Charger[]>();
  for (const charger of chargers) groups.set(charger.city, [...(groups.get(charger.city) ?? []), charger]);
  return groups;
}
