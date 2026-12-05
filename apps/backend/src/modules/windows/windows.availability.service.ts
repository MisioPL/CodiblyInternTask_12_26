import { DomainError } from '../../shared/errors/DomainError.js';
import type { ChargersRepository } from '../chargers/chargers.repository.js';
import { SLOTS_PER_HOUR, type CleanSource } from '../energy/energy.constants.js';
import type { EnergyService } from '../energy/energy.service.js';
import type { ReservationsRepository } from '../reservations/reservations.repository.js';
import { findAvailableWindows, type FoundWindow } from './windows.availability.js';
import {
  SLOT_MS,
  averageShare,
  describeSearchRange,
  scoreInTenths,
  searchSlotsOf,
} from './windows.helpers.js';
import type { AvailableWindowDto, AvailableWindowResult } from './windows.types.js';

// Not cached: the search is O(T*C + T) over at most ~100 slots and a few chargers, and the
// answer changes with every reservation, so a cache would only add a way to show stale data.
export class AvailabilityService {
  constructor(
    private readonly energy: Pick<EnergyService, 'getForecast'>,
    private readonly chargers: ChargersRepository,
    private readonly reservations: ReservationsRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async findAvailableWindow(
    hours: number,
    sources: readonly CleanSource[],
  ): Promise<AvailableWindowResult> {
    const forecast = await this.energy.getForecast();
    const { dates, slots } = searchSlotsOf(forecast);
    const sorted = [...slots].sort((a, b) => a.from.getTime() - b.from.getTime());
    const firstSlot = sorted[0];
    const lastSlot = sorted.at(-1);
    if (!firstSlot || !lastSlot) throw notEnoughData();

    // Grid of 30-minute slots from the first to the last searched one; gaps in the data are null.
    const gridStart = firstSlot.from.getTime();
    const slotCount = Math.round((lastSlot.from.getTime() - gridStart) / SLOT_MS) + 1;
    const scores = new Array<number | null>(slotCount).fill(null);
    for (const slot of sorted) {
      scores[Math.round((slot.from.getTime() - gridStart) / SLOT_MS)] = scoreInTenths(slot, sources);
    }

    const gridEnd = gridStart + slotCount * SLOT_MS;
    const [chargers, reservations] = await Promise.all([
      this.chargers.findAll(),
      this.reservations.findOverlapping(new Date(gridStart), new Date(gridEnd)),
    ]);
    const chargerIndex = new Map(chargers.map((charger, index) => [charger.id, index]));
    const free = chargers.map(() => new Array<boolean>(slotCount).fill(true));
    for (const reservation of reservations) {
      const row = free[chargerIndex.get(reservation.chargerId) ?? -1];
      if (!row) continue;
      const from = Math.max(0, Math.floor((reservation.startsAt.getTime() - gridStart) / SLOT_MS));
      const to = Math.min(slotCount, Math.ceil((reservation.endsAt.getTime() - gridStart) / SLOT_MS));
      for (let slot = from; slot < to; slot++) row[slot] = false;
    }

    // A reservation must start after now, so only slots that start later can begin a window.
    const firstStart = Math.max(0, Math.floor((this.now().getTime() - gridStart) / SLOT_MS) + 1);
    const length = hours * SLOTS_PER_HOUR;
    const { ideal, bestAvailable, idealShorter } = findAvailableWindows({
      scores,
      free,
      length,
      firstStart,
    });
    if (!ideal) throw notEnoughData();

    const toDto = (found: FoundWindow, slotsLong = length): AvailableWindowDto => {
      const start = gridStart + found.first * SLOT_MS;
      return {
        start: new Date(start).toISOString(),
        end: new Date(start + slotsLong * SLOT_MS).toISOString(),
        cleanShare: averageShare(found.total, slotsLong),
        chargerIds: found.chargers.map((index) => chargers[index]!.id),
      };
    };

    return {
      hours,
      sources: [...sources],
      searchRange: describeSearchRange(dates, sorted),
      ideal: { ...toDto(ideal), available: ideal.chargers.length > 0 },
      bestAvailable: bestAvailable && toDto(bestAvailable),
      idealShorter: idealShorter && {
        ...toDto(idealShorter, idealShorter.slots),
        hours: idealShorter.slots / SLOTS_PER_HOUR,
      },
    };
  }
}

function notEnoughData(): DomainError {
  return new DomainError(
    'NOT_ENOUGH_DATA',
    'Not enough forecast data to find a charging window of the requested length',
  );
}
