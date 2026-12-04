import { DomainError } from '../../shared/errors/DomainError.js';
import { ukDateOf, type UkDate } from '../../shared/time.js';
import { CLEAN_SOURCES, SLOT_MINUTES, type CleanSource } from '../energy/energy.constants.js';
import { countSlotsInDay } from '../energy/energy.helpers.js';
import type { EnergyService, Forecast } from '../energy/energy.service.js';
import type { Slot } from '../energy/energy.types.js';
import { MAX_CHARGING_HOURS, MIN_CHARGING_HOURS } from './windows.constants.js';
import {
  ceilToSlot,
  contextAround,
  findBestWindow,
  findWorstWindow,
  windowStartingAt,
} from './windows.helpers.js';
import type {
  ChargingWindow,
  ChargingWindowResult,
  ContextSlot,
  SearchRange,
  WindowDto,
} from './windows.types.js';

// Everything that depends only on the forecast, not on the current time.
interface SearchOutcome {
  best: ChargingWindow;
  worst: ChargingWindow;
  context: ContextSlot[];
  searchRange: SearchRange;
}

export class WindowsService {
  private cachedVersion: string | null = null;
  // Results for the cached data version, keyed by hours and sources (at most 6 x 31 entries).
  private outcomes = new Map<string, SearchOutcome | null>();

  constructor(
    private readonly energy: Pick<EnergyService, 'getForecast'>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async findBestWindow(hours: number, sources: CleanSource[]): Promise<ChargingWindowResult> {
    const forecast = await this.energy.getForecast();
    this.syncWithVersion(forecast);

    const outcome = this.outcomeFor(forecast, hours, sources);
    if (!outcome) {
      throw new DomainError(
        'NOT_ENOUGH_DATA',
        'Not enough forecast data to find a charging window of the requested length',
      );
    }

    // Depends on the current time, so it is computed per request.
    const fromNow = windowStartingAt(forecast.slots, ceilToSlot(this.now()), hours, sources);

    return {
      ...toDto(outcome.best),
      hours,
      sources,
      searchRange: outcome.searchRange,
      context: outcome.context,
      comparison: { fromNow: fromNow ? toDto(fromNow) : null, worst: toDto(outcome.worst) },
    };
  }

  // A new data version invalidates everything and precomputes the default (all sources) windows.
  private syncWithVersion(forecast: Forecast): void {
    if (forecast.dataVersion === this.cachedVersion) return;

    this.cachedVersion = forecast.dataVersion;
    this.outcomes = new Map();
    for (let hours = MIN_CHARGING_HOURS; hours <= MAX_CHARGING_HOURS; hours += 1) {
      this.outcomeFor(forecast, hours, CLEAN_SOURCES);
    }
  }

  private outcomeFor(
    forecast: Forecast,
    hours: number,
    sources: readonly CleanSource[],
  ): SearchOutcome | null {
    const key = `${hours}|${sources.join(',')}`;
    const cached = this.outcomes.get(key);
    if (cached !== undefined) return cached;

    const outcome = search(forecast, hours, sources);
    this.outcomes.set(key, outcome);
    return outcome;
  }
}

function search(
  { dates, slots }: Forecast,
  hours: number,
  sources: readonly CleanSource[],
): SearchOutcome | null {
  // The search covers tomorrow and the day after tomorrow (UK dates); today's slots
  // are only used for the "start now" comparison and the chart context.
  const searchDates = dates.slice(1);
  const searchSlots = slots.filter((slot) => searchDates.includes(ukDateOf(slot.from)));

  const best = findBestWindow(searchSlots, hours, sources);
  const worst = findWorstWindow(searchSlots, hours, sources);
  if (!best || !worst) return null;

  return {
    best,
    worst,
    context: contextAround(slots, best, sources),
    searchRange: describeSearchRange(searchDates, searchSlots),
  };
}

function toDto(window: ChargingWindow): WindowDto {
  return {
    start: window.start.toISOString(),
    end: window.end.toISOString(),
    cleanShare: window.cleanShare,
  };
}

function describeSearchRange(dates: UkDate[], slots: Slot[]): SearchRange {
  const lastSlot = slots.at(-1);
  const complete = dates.every(
    (date) => slots.filter((slot) => ukDateOf(slot.from) === date).length === countSlotsInDay(date),
  );
  return {
    until: new Date((lastSlot?.from.getTime() ?? 0) + SLOT_MINUTES * 60_000).toISOString(),
    complete,
  };
}
