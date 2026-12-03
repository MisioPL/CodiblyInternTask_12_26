import { addUkDays, ukDateOf, ukDayStart } from '../../shared/time.js';
import type { CarbonClient } from './carbon.client.js';
import { FORECAST_DAYS } from './energy.constants.js';
import { buildEnergyMix } from './energy.helpers.js';
import type { EnergyMix } from './energy.types.js';

export class EnergyService {
  constructor(
    private readonly carbon: Pick<CarbonClient, 'fetchGeneration'>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getMix(): Promise<EnergyMix> {
    const today = ukDateOf(this.now());
    const dates = Array.from({ length: FORECAST_DAYS }, (_, index) => addUkDays(today, index));
    const from = ukDayStart(today);
    const to = ukDayStart(addUkDays(today, FORECAST_DAYS));

    const slots = await this.carbon.fetchGeneration(from, to);
    return buildEnergyMix(slots, dates);
  }
}
