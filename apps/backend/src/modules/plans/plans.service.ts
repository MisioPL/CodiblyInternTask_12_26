import { DomainError } from '../../shared/errors/DomainError.js';
import { HOUR_MS } from '../../shared/time.js';
import type { ChargersRepository } from '../chargers/chargers.repository.js';
import { SLOTS_PER_HOUR, type CleanSource } from '../energy/energy.constants.js';
import { notEnoughForecastData } from '../energy/energy.errors.js';
import { scoreInTenths } from '../energy/energy.scoring.js';
import type { EnergyService } from '../energy/energy.service.js';
import type { ReservationsRepository } from '../reservations/reservations.repository.js';
import { averageShare } from '../windows/windows.helpers.js';
import { findPlanVariants } from './plans.algorithm.js';
import type { ChargingPlanResult, PlanVariantDto } from './plans.types.js';

interface PlanRequest {
  hours: number;
  sources: readonly CleanSource[];
  readyBy?: Date | undefined;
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

  async findPlans({ hours, sources, readyBy, maxParts }: PlanRequest): Promise<ChargingPlanResult> {
    const now = this.now().getTime();
    if (readyBy && readyBy.getTime() <= now) {
      throw new DomainError('IN_PAST', 'The time the charging has to be ready by is in the past');
    }

    const forecast = await this.energy.getForecast();

    // Whole hours with data: an hour needs both of its half-hour slots to be scored.
    const byHour = new Map<number, { total: number; slots: number }>();
    for (const slot of forecast.slots) {
      const hour = Math.floor(slot.from.getTime() / HOUR_MS);
      const entry = byHour.get(hour) ?? { total: 0, slots: 0 };
      entry.total += scoreInTenths(slot, sources);
      entry.slots += 1;
      byHour.set(hour, entry);
    }
    const lastDataHour = Math.max(...byHour.keys());

    // A part has to start after now and on a full hour, so the grid starts at the next full hour.
    const firstHour = Math.floor(now / HOUR_MS) + 1;
    const forecastEnd = lastDataHour + 1;
    const requestedEnd = readyBy ? Math.floor(readyBy.getTime() / HOUR_MS) : forecastEnd;
    const endHour = Math.min(requestedEnd, forecastEnd);
    const hourCount = endHour - firstHour;
    if (!Number.isFinite(lastDataHour) || hourCount < hours) throw notEnoughForecastData(NOT_ENOUGH_FOR_PLAN);

    const scores = Array.from({ length: hourCount }, (_, index) => {
      const entry = byHour.get(firstHour + index);
      return entry && entry.slots === SLOTS_PER_HOUR ? entry.total : null;
    });

    const gridStart = firstHour * HOUR_MS;
    const gridEnd = endHour * HOUR_MS;
    const [chargers, reservations] = await Promise.all([
      this.chargers.findAll(),
      this.reservations.findOverlapping(new Date(gridStart), new Date(gridEnd)),
    ]);
    const chargerIndex = new Map(chargers.map((charger, index) => [charger.id, index]));
    const free = chargers.map(() => new Array<boolean>(hourCount).fill(true));
    for (const reservation of reservations) {
      const row = free[chargerIndex.get(reservation.chargerId) ?? -1];
      if (!row) continue;
      const from = Math.max(0, Math.floor((reservation.startsAt.getTime() - gridStart) / HOUR_MS));
      const to = Math.min(hourCount, Math.ceil((reservation.endsAt.getTime() - gridStart) / HOUR_MS));
      for (let hour = from; hour < to; hour++) row[hour] = false;
    }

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
    const variants: PlanVariantDto[] = found.map((variant) => ({
      kind: variant.kind,
      cleanShare: averageShare(variant.total, hours * SLOTS_PER_HOUR),
      city: chargers[variant.blocks[0]!.charger]!.city,
      parts: variant.blocks.map((block) => {
        const total = scores
          .slice(block.first, block.first + block.hours)
          .reduce<number>((sum, score) => sum + (score ?? 0), 0);
        return {
          start: toIso(block.first),
          end: toIso(block.first + block.hours),
          hours: block.hours,
          chargerId: chargers[block.charger]!.id,
          cleanShare: averageShare(total, block.hours * SLOTS_PER_HOUR),
        };
      }),
    }));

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
