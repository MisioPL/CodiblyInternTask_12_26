import { addUkDays, ukDateOf, ukDayStart, type UkDate } from '../../shared/time.js';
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

export class EnergyService {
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

    const slots: Slot[] = await this.carbon.fetchGeneration(from, to);
    return { dates, slots, dataVersion: computeDataVersion(dates, slots), validUntil: nextRefreshAt(now) };
  }
}
