import { DomainError } from '../../shared/errors/DomainError.js';
import { ukDateOf } from '../../shared/time.js';
import type { CleanSource } from '../energy/energy.constants.js';
import type { EnergyService } from '../energy/energy.service.js';
import {
  ceilToSlot,
  contextAround,
  findBestWindow,
  findWorstWindow,
  windowStartingAt,
} from './windows.helpers.js';
import type { ChargingWindow, ChargingWindowResult, WindowDto } from './windows.types.js';

export class WindowsService {
  constructor(
    private readonly energy: Pick<EnergyService, 'getForecast'>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async findBestWindow(hours: number, sources: CleanSource[]): Promise<ChargingWindowResult> {
    const { dates, slots } = await this.energy.getForecast();

    // The search covers tomorrow and the day after tomorrow (UK dates); today's slots
    // are only used for the "start now" comparison and the chart context.
    const searchDates = dates.slice(1);
    const searchSlots = slots.filter((slot) => searchDates.includes(ukDateOf(slot.from)));

    const best = findBestWindow(searchSlots, hours, sources);
    const worst = findWorstWindow(searchSlots, hours, sources);
    if (!best || !worst) {
      throw new DomainError(
        'NOT_ENOUGH_DATA',
        'Not enough forecast data to find a charging window of the requested length',
      );
    }

    const fromNow = windowStartingAt(slots, ceilToSlot(this.now()), hours, sources);

    return {
      ...toDto(best),
      hours,
      sources,
      context: contextAround(slots, best, sources),
      comparison: { fromNow: fromNow ? toDto(fromNow) : null, worst: toDto(worst) },
    };
  }
}

function toDto(window: ChargingWindow): WindowDto {
  return {
    start: window.start.toISOString(),
    end: window.end.toISOString(),
    cleanShare: window.cleanShare,
  };
}
