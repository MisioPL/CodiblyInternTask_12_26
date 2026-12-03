import { addUkDays, ukDateOf, ukDayStart, type UkDate } from '../../shared/time.js';
import type { CarbonClient } from './carbon.client.js';
import { FORECAST_DAYS } from './energy.constants.js';
import { buildEnergyMix } from './energy.helpers.js';
import type { EnergyIntervals, EnergyMix, Slot } from './energy.types.js';
import { buildIntervals } from './intervals.helpers.js';

export interface Forecast {
  // UK calendar dates covered by the forecast: today, tomorrow, the day after.
  dates: UkDate[];
  slots: Slot[];
}

export class EnergyService {
  constructor(
    private readonly carbon: Pick<CarbonClient, 'fetchGeneration'>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getForecast(): Promise<Forecast> {
    const today = ukDateOf(this.now());
    const dates = Array.from({ length: FORECAST_DAYS }, (_, index) => addUkDays(today, index));
    const from = ukDayStart(today);
    const to = ukDayStart(addUkDays(today, FORECAST_DAYS));

    const slots = await this.carbon.fetchGeneration(from, to);
    return { dates, slots };
  }

  async getMix(): Promise<EnergyMix> {
    const { dates, slots } = await this.getForecast();
    return buildEnergyMix(slots, dates);
  }

  async getIntervals(): Promise<EnergyIntervals> {
    const { dates, slots } = await this.getForecast();
    return buildIntervals(slots, dates);
  }
}
