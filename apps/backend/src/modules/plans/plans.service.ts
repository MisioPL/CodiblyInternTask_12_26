import { DomainError } from '../../shared/errors/DomainError.js';
import { DAY_MS, HOUR_MS } from '../../shared/time.js';
import type { ChargersRepository } from '../chargers/chargers.repository.js';
import { SLOTS_PER_HOUR, type CleanSource } from '../energy/energy.constants.js';
import { notEnoughForecastData } from '../energy/energy.errors.js';
import { scoreInTenths } from '../energy/energy.scoring.js';
import type { EnergyService } from '../energy/energy.service.js';
import type { ChargerDto } from '../chargers/chargers.types.js';
import type { Slot } from '../energy/energy.types.js';
import { MAX_RESERVATION_AHEAD_DAYS } from '../reservations/reservations.constants.js';
import type { ReservationsRepository } from '../reservations/reservations.repository.js';
import { buildFreeGrid } from '../windows/windows.grid.js';
import { averageShare } from '../windows/windows.helpers.js';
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
    const byHour = scoreByHour(forecast.slots, sources);
    const lastDataHour = Math.max(...byHour.keys());

    // A part has to start after now and on a full hour, so the grid starts at the next full hour.
    // The search ends where the forecast ends, like the search for a window (searchSlotsOf), unless
    // the driver's deadline comes first. Only the start differs: a window is looked for tomorrow and
    // the day after (the task), a plan from now, because a plan has a deadline and today can fit it.
    const nextHour = Math.floor(now / HOUR_MS) + 1;
    const firstHour = from ? Math.max(nextHour, Math.ceil(from.getTime() / HOUR_MS)) : nextHour;
    const forecastEnd = lastDataHour + 1;
    const requestedEnd = readyBy ? Math.floor(readyBy.getTime() / HOUR_MS) : forecastEnd;
    const endHour = Math.min(requestedEnd, forecastEnd);
    const hourCount = endHour - firstHour;
    if (!Number.isFinite(lastDataHour) || hourCount < hours) throw notEnoughForecastData(NOT_ENOUGH_FOR_PLAN);

    const scores = Array.from({ length: hourCount }, (_, index) => {
      const entry = byHour.get(firstHour + index);
      return entry?.slots === SLOTS_PER_HOUR ? entry.total : null;
    });

    const gridStart = firstHour * HOUR_MS;
    const reservations = await this.reservations.findOverlapping(
      new Date(gridStart),
      new Date(endHour * HOUR_MS),
    );
    const free = buildFreeGrid(
      chargers.map((charger) => charger.id),
      reservations,
      gridStart,
      HOUR_MS,
      hourCount,
    );

    const cityNames = [...new Set(chargers.map((charger) => charger.city))];
    const found = findPlanVariants(
      {
        scores,
        free,
        cities: chargers.map((charger) => cityNames.indexOf(charger.city)),
        firstHour: 0,
      },
      { hours, maxParts },
    );
    if (found.length === 0) throw notEnoughForecastData(NOT_ENOUGH_FOR_PLAN);

    const toIso = (hour: number) => new Date(gridStart + hour * HOUR_MS).toISOString();
    const variants = found.map((variant) => toVariantDto(variant, scores, chargers, toIso));

    return {
      hours,
      sources: [...sources],
      maxParts,
      readyBy: toIso(hourCount),
      searchRange: { until: toIso(hourCount), complete: requestedEnd <= forecastEnd },
      variants,
    };
  }
}

const NOT_ENOUGH_FOR_PLAN =
  'Not enough forecast data to plan a charge of the requested length before that time';

// Whole hours with data: an hour needs both of its half-hour slots to be scored.
function scoreByHour(slots: readonly Slot[], sources: readonly CleanSource[]) {
  const byHour = new Map<number, { total: number; slots: number }>();
  for (const slot of slots) {
    const hour = Math.floor(slot.from.getTime() / HOUR_MS);
    const entry = byHour.get(hour) ?? { total: 0, slots: 0 };
    entry.total += scoreInTenths(slot, sources);
    entry.slots += 1;
    byHour.set(hour, entry);
  }
  return byHour;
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
      const total = scores
        .slice(block.first, block.first + block.hours)
        .reduce<number>((sum, score) => sum + (score ?? 0), 0);
      return {
        start: toIso(block.first),
        end: toIso(block.first + block.hours),
        hours: block.hours,
        chargerId: chargerAt(chargers, block.charger).id,
        cleanShare: averageShare(total, block.hours * SLOTS_PER_HOUR),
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
