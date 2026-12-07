import { CLEAN_SOURCES, type CleanSource } from '../energy/energy.constants.js';
import { notEnoughForecastData } from '../energy/energy.errors.js';
import type { EnergyService, Forecast } from '../energy/energy.service.js';
import { MAX_CHARGING_HOURS, MAX_TIED_WINDOWS, MIN_CHARGING_HOURS } from './windows.constants.js';
import {
  contextAround,
  describeSearchRange,
  findBestWindow,
  findTiedWindows,
  findWorstWindow,
  searchSlotsOf,
  searchStartOf,
  windowStartingAt,
} from './windows.helpers.js';
import type {
  ChargingWindow,
  ChargingWindowResult,
  ContextSlot,
  SearchRange,
  WindowDto,
} from './windows.types.js';

// Everything that depends only on the forecast and on where the search starts (not on anything else
// about the current time).
interface SearchOutcome {
  best: ChargingWindow;
  // The window that begins at the start of the search: starting right away. It can be the best one.
  fromStart: ChargingWindow | null;
  ties: ChargingWindow[];
  worst: ChargingWindow;
  context: ContextSlot[];
  searchRange: SearchRange;
}

export class WindowsService {
  // The results are valid for one data version and one start of the search. The start moves every
  // half hour, so a new one empties the cache like a new version does (and a cache keyed by the start
  // would only grow); within a half hour all requests share the entries, keyed by hours and sources
  // (at most 6 x 31).
  private cachedVersion: string | null = null;
  private cachedStart: number | null = null;
  private outcomes = new Map<string, SearchOutcome | null>();

  constructor(
    private readonly energy: Pick<EnergyService, 'getForecast'>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async findBestWindow(hours: number, sources: CleanSource[]): Promise<ChargingWindowResult> {
    const forecast = await this.energy.getForecast();
    const start = searchStartOf(this.now());
    this.syncWith(forecast, start);

    const outcome = this.outcomeFor(forecast, start, hours, sources);
    if (!outcome) {
      throw notEnoughForecastData();
    }

    return {
      ...toDto(outcome.best),
      ties: outcome.ties.map(toDto),
      hours,
      sources,
      searchRange: outcome.searchRange,
      context: outcome.context,
      comparison: {
        fromNow: outcome.fromStart ? toDto(outcome.fromStart) : null,
        worst: toDto(outcome.worst),
      },
    };
  }

  // A new data version or a new start invalidates everything and precomputes the default (all sources) windows.
  private syncWith(forecast: Forecast, start: Date): void {
    if (forecast.dataVersion === this.cachedVersion && start.getTime() === this.cachedStart) return;

    this.cachedVersion = forecast.dataVersion;
    this.cachedStart = start.getTime();
    this.outcomes = new Map();
    for (let hours = MIN_CHARGING_HOURS; hours <= MAX_CHARGING_HOURS; hours += 1) {
      this.outcomeFor(forecast, start, hours, CLEAN_SOURCES);
    }
  }

  private outcomeFor(
    forecast: Forecast,
    start: Date,
    hours: number,
    sources: readonly CleanSource[],
  ): SearchOutcome | null {
    const key = `${hours}|${sources.join(',')}`;
    const cached = this.outcomes.get(key);
    if (cached !== undefined) return cached;

    const outcome = search(forecast, start, hours, sources);
    this.outcomes.set(key, outcome);
    return outcome;
  }
}

function search(
  { dates, slots }: Forecast,
  start: Date,
  hours: number,
  sources: readonly CleanSource[],
): SearchOutcome | null {
  const searchSlots = searchSlotsOf({ slots }, start);

  const best = findBestWindow(searchSlots, hours, sources);
  const worst = findWorstWindow(searchSlots, hours, sources);
  if (!best || !worst) return null;

  return {
    best,
    fromStart: windowStartingAt(searchSlots, start, hours, sources),
    ties: findTiedWindows(searchSlots, hours, sources, best, MAX_TIED_WINDOWS),
    worst,
    context: contextAround(slots, best, sources),
    searchRange: describeSearchRange(dates, searchSlots, start),
  };
}

function toDto(window: ChargingWindow): WindowDto {
  return {
    start: window.start.toISOString(),
    end: window.end.toISOString(),
    cleanShare: window.cleanShare,
  };
}
