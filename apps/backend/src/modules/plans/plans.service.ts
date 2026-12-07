import { DomainError } from '../../shared/errors/DomainError.js';
import { DAY_MS } from '../../shared/time.js';
import type { ChargersRepository } from '../chargers/chargers.repository.js';
import { SLOTS_PER_HOUR, SLOT_MS, type CleanSource } from '../energy/energy.constants.js';
import { notEnoughForecastData } from '../energy/energy.errors.js';
import { scoreInTenths } from '../energy/energy.scoring.js';
import type { EnergyService } from '../energy/energy.service.js';
import type { ChargerDto } from '../chargers/chargers.types.js';
import type { Slot } from '../energy/energy.types.js';
import { MAX_RESERVATION_AHEAD_DAYS } from '../reservations/reservations.constants.js';
import type { ReservationsRepository } from '../reservations/reservations.repository.js';
import { buildFreeGrid } from '../windows/windows.grid.js';
import { averageShare, searchStartOf } from '../windows/windows.helpers.js';
import { findPlanVariants, type PlanVariant } from './plans.algorithm.js';
import type { ChargingPlanResult, PlanVariantDto } from './plans.types.js';

interface PlanRequest {
  hours: number;
  sources: readonly CleanSource[];
  readyBy?: Date | undefined;
  from?: Date | undefined;
  city?: string | undefined;
  maxParts: number;
}

// Not cached, like the availability search: it depends on the reservations, which change often,
// and one search is O(T*C + T*hours^2*parts) over at most ~100 hours.
export class PlansService {
  constructor(
    private readonly energy: Pick<EnergyService, 'getForecast'>,
    private readonly chargers: ChargersRepository,
    private readonly reservations: ReservationsRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async findPlans({
    hours,
    sources,
    readyBy,
    from,
    city,
    maxParts,
  }: PlanRequest): Promise<ChargingPlanResult> {
    const now = this.now().getTime();
    if (readyBy && readyBy.getTime() <= now) {
      throw new DomainError('IN_PAST', 'The time the charging has to be ready by is in the past');
    }
    // A plan ends where a reservation may no longer start, so the deadline gets the same limit.
    const latestReadyBy = new Date(now + MAX_RESERVATION_AHEAD_DAYS * DAY_MS);
    if (readyBy && readyBy.getTime() > latestReadyBy.getTime()) {
      throw new DomainError(
        'TOO_FAR',
        `The charging cannot be planned for a time more than ${MAX_RESERVATION_AHEAD_DAYS} days ahead`,
        { latestStart: latestReadyBy.toISOString() },
      );
    }

    if (from && from.getTime() > latestReadyBy.getTime()) {
      throw new DomainError(
        'TOO_FAR',
        `The charging cannot be planned to start more than ${MAX_RESERVATION_AHEAD_DAYS} days ahead`,
        { latestStart: latestReadyBy.toISOString() },
      );
    }

    const allChargers = await this.chargers.findAll();
    const chargers = city ? allChargers.filter((charger) => charger.city === city) : allChargers;
    if (city && chargers.length === 0)
      throw new DomainError('UNKNOWN_CITY', 'There are no chargers in that city');

    const forecast = await this.energy.getForecast();
    const scoreBySlot = scoreBySlotOf(forecast.slots, sources);
    const lastSlot = Math.max(...scoreBySlot.keys());

    // The grid is made of half-hour cells, like the search for a window, and begins where that search
    // begins (searchStartOf), or at the requested start when that is later. A part may start in any
    // cell, so on the half hour too, like a reservation; it is a whole number of hours long. The
    // search ends where the forecast ends, unless the driver's deadline comes first.
    const searchStart = searchStartOf(new Date(now)).getTime();
    const gridStart = from ? Math.max(searchStart, searchStartOf(from).getTime()) : searchStart;
    const forecastEnd = lastSlot + SLOT_MS;
    const requestedEnd = readyBy ? Math.floor(readyBy.getTime() / SLOT_MS) * SLOT_MS : forecastEnd;
    const endMs = Math.min(requestedEnd, forecastEnd);
    const cellCount = Math.round((endMs - gridStart) / SLOT_MS);
    if (!Number.isFinite(lastSlot) || cellCount < hours * SLOTS_PER_HOUR) {
      throw notEnoughForecastData(NOT_ENOUGH_FOR_PLAN);
    }

    const scores = Array.from(
      { length: cellCount },
      (_, index) => scoreBySlot.get(gridStart + index * SLOT_MS) ?? null,
    );

    const reservations = await this.reservations.findOverlapping(new Date(gridStart), new Date(endMs));
    const free = buildFreeGrid(
      chargers.map((charger) => charger.id),
      reservations,
      gridStart,
      SLOT_MS,
      cellCount,
    );

    const cityNames = [...new Set(chargers.map((charger) => charger.city))];
    const found = findPlanVariants(
      {
        scores,
        free,
        cities: chargers.map((charger) => cityNames.indexOf(charger.city)),
        firstHour: 0,
        cellsPerHour: SLOTS_PER_HOUR,
      },
      { hours, maxParts },
    );
    if (found.length === 0) throw notEnoughForecastData(NOT_ENOUGH_FOR_PLAN);

    const toIso = (cell: number) => new Date(gridStart + cell * SLOT_MS).toISOString();
    const variants = found.map((variant) => toVariantDto(variant, scores, chargers, toIso));

    return {
      hours,
      sources: [...sources],
      maxParts,
      readyBy: toIso(cellCount),
      searchRange: { until: toIso(cellCount), complete: requestedEnd <= forecastEnd },
      variants,
    };
  }
}

const NOT_ENOUGH_FOR_PLAN =
  'Not enough forecast data to plan a charge of the requested length before that time';

// The score of each half-hour slot, by the instant it starts.
function scoreBySlotOf(slots: readonly Slot[], sources: readonly CleanSource[]) {
  return new Map(slots.map((slot) => [slot.from.getTime(), scoreInTenths(slot, sources)]));
}

function toVariantDto(
  variant: PlanVariant,
  scores: readonly (number | null)[],
  chargers: readonly ChargerDto[],
  toIso: (hour: number) => string,
): PlanVariantDto {
  return {
    kind: variant.kind,
    cleanShare: averageShare(variant.total, scoresToSlots(variant)),
    city: chargerAt(chargers, variant.blocks[0]?.charger).city,
    parts: variant.blocks.map((block) => {
      const cells = block.hours * SLOTS_PER_HOUR;
      const total = scores
        .slice(block.first, block.first + cells)
        .reduce<number>((sum, score) => sum + (score ?? 0), 0);
      return {
        start: toIso(block.first),
        end: toIso(block.first + cells),
        hours: block.hours,
        chargerId: chargerAt(chargers, block.charger).id,
        cleanShare: averageShare(total, cells),
      };
    }),
  };
}

const scoresToSlots = (variant: PlanVariant) =>
  variant.blocks.reduce((sum, block) => sum + block.hours, 0) * SLOTS_PER_HOUR;

// The algorithm only returns indexes of chargers it was given, so a missing one is a bug.
function chargerAt(chargers: readonly ChargerDto[], index: number | undefined): ChargerDto {
  const charger = index === undefined ? undefined : chargers[index];
  if (!charger) throw new Error('The plan points at a charger that does not exist');
  return charger;
}
