import { useState } from 'react';
import type { Charger } from '../../api/types';

// Chargers of one city together, in the order the server sends them.
function groupByCity(chargers: Charger[]): Map<string, Charger[]> {
  const groups = new Map<string, Charger[]>();
  for (const charger of chargers) groups.set(charger.city, [...(groups.get(charger.city) ?? []), charger]);
  return groups;
}

// Which city is shown and which of its chargers can be picked. The city follows the chosen charger
// (a suggestion may pick one elsewhere) unless the user picked a city, else it is the first one.
export function useChargerCity(
  chargers: Charger[] | undefined,
  chargerId: string,
  setChargerId: (id: string) => void,
) {
  const [pickedCity, setPickedCity] = useState<string | null>(null);
  const byCity = groupByCity(chargers ?? []);
  const cities = [...byCity.keys()];
  const chosenCharger = chargers?.find((charger) => charger.id === chargerId);
  const city = pickedCity ?? chosenCharger?.city ?? cities[0] ?? '';

  return {
    cities,
    city,
    inCity: byCity.get(city) ?? [],
    chosenCharger,
    changeCity: (next: string) => {
      setPickedCity(next);
      if (chosenCharger && chosenCharger.city !== next) setChargerId('');
    },
    followCharger: () => setPickedCity(null),
  };
}
