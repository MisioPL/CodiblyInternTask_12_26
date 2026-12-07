import { addUkDays, ukDateOf, ukDayStart, type UkDate } from '../../shared/time.js';
import { IntegrationError } from '../../shared/errors/IntegrationError.js';
import { logger } from '../../shared/logger.js';
import type { SingleFlightCache } from '../../shared/cache/SingleFlightCache.js';
import type { CarbonClient } from './carbon.client.js';
import { computeDataVersion } from './energy.dataVersion.js';
import { FORECAST_DAYS } from './energy.constants.js';
import { buildEnergyMix, nextRefreshAt } from './energy.helpers.js';
import type { EnergyIntervals, EnergyMix, Slot } from './energy.types.js';
import { buildIntervals } from './intervals.helpers.js';

export interface Forecast {
  // UK calendar dates covered by the forecast: today, tomorrow, the day after.
  dates: UkDate[];
  slots: Slot[];
  // Changes whenever the dates or the slot values change.
  dataVersion: string;
  // When the provider is expected to have newer data.
  validUntil: Date;
}

const FORECAST_KEY = 'forecast';
// How soon the provider is asked again while its older data is being served.
const STALE_RETRY_MS = 60_000;
const retryAt = (now: Date) => new Date(now.getTime() + STALE_RETRY_MS);

export class EnergyService {
  private lastLoaded?: Forecast;

  constructor(
    private readonly carbon: Pick<CarbonClient, 'fetchGeneration'>,
    private readonly now: () => Date = () => new Date(),
    private readonly cache?: SingleFlightCache<Forecast>,
  ) {}

  async getForecast(): Promise<Forecast> {
    if (!this.cache) return this.loadForecast();

    return this.cache.getOrLoad(FORECAST_KEY, async () => {
      const forecast = await this.loadForecast();
      return { value: forecast, ttlMs: forecast.validUntil.getTime() - this.now().getTime() };
    });
  }

  async getMix(): Promise<EnergyMix> {
    return this.mixFrom(await this.getForecast());
  }

  async getIntervals(): Promise<EnergyIntervals> {
    return this.intervalsFrom(await this.getForecast());
  }

  mixFrom({ slots, dates }: Forecast): EnergyMix {
    return buildEnergyMix(slots, dates);
  }

  intervalsFrom({ slots, dates }: Forecast): EnergyIntervals {
    return buildIntervals(slots, dates);
  }

  // Seconds a client may reuse a response built from this forecast.
  maxAgeSeconds(forecast: Forecast): number {
    return Math.max(0, Math.floor((forecast.validUntil.getTime() - this.now().getTime()) / 1000));
  }

  private async loadForecast(): Promise<Forecast> {
    const now = this.now();
    const today = ukDateOf(now);
    const dates = Array.from({ length: FORECAST_DAYS }, (_, index) => addUkDays(today, index));
    const from = ukDayStart(today);
    const to = ukDayStart(addUkDays(today, FORECAST_DAYS));

    let slots: Slot[];
    try {
      slots = await this.carbon.fetchGeneration(from, to);
    } catch (error) {
      return this.staleForecast(error, today, now);
    }

    // An empty answer is no forecast: the forecast loaded earlier is served in its place, and with
    // nothing earlier the empty one is kept only for a minute, not until the next half hour.
    if (slots.length === 0) {
      const last = this.usableLast(today);
      if (last) return this.serveAgain(last, now);
      return { dates, slots, dataVersion: computeDataVersion(dates, slots), validUntil: retryAt(now) };
    }

    const forecast = {
      dates,
      slots,
      dataVersion: computeDataVersion(dates, slots),
      validUntil: nextRefreshAt(now),
    };
    this.lastLoaded = forecast;
    return forecast;
  }

  // When the provider cannot be reached, the forecast loaded earlier is better than an error, as
  // long as it still covers today. It is served for a minute at a time, then the provider is asked
  // again.
  private staleForecast(error: unknown, today: UkDate, now: Date): Forecast {
    const last = this.usableLast(today);
    if (!(error instanceof IntegrationError) || !last) throw error;
    logger.error('Carbon Intensity API failed, serving the forecast loaded earlier', error);
    return this.serveAgain(last, now);
  }

  // The forecast loaded earlier, if it still covers today.
  private usableLast(today: UkDate): Forecast | undefined {
    return this.lastLoaded?.dates.includes(today) ? this.lastLoaded : undefined;
  }

  private serveAgain(last: Forecast, now: Date): Forecast {
    return { ...last, validUntil: retryAt(now) };
  }
}
