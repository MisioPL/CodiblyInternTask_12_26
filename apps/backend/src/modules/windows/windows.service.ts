import { DomainError } from '../../shared/errors/DomainError.js';
import { CLEAN_SOURCES, type CleanSource } from '../energy/energy.constants.js';
import type { EnergyService, Forecast } from '../energy/energy.service.js';
import { MAX_CHARGING_HOURS, MAX_TIED_WINDOWS, MIN_CHARGING_HOURS } from './windows.constants.js';
import {
  ceilToSlot,
  contextAround,
  describeSearchRange,
  findBestWindow,
  findTiedWindows,
  findWorstWindow,
  searchSlotsOf,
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
  ties: ChargingWindow[];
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
      ties: outcome.ties.map(toDto),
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
  const { dates: searchDates, slots: searchSlots } = searchSlotsOf({ dates, slots });

  const best = findBestWindow(searchSlots, hours, sources);
  const worst = findWorstWindow(searchSlots, hours, sources);
  if (!best || !worst) return null;

  return {
    best,
    ties: findTiedWindows(searchSlots, hours, sources, best, MAX_TIED_WINDOWS),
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

