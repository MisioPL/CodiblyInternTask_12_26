import { DomainError } from '../../shared/errors/DomainError.js';
import { ukDateOf, type UkDate } from '../../shared/time.js';
import { SLOT_MINUTES } from '../energy/energy.constants.js';
import { countSlotsInDay } from '../energy/energy.helpers.js';
import type { CleanSource } from '../energy/energy.constants.js';
import type { EnergyService } from '../energy/energy.service.js';
import type { Slot } from '../energy/energy.types.js';
import {
  ceilToSlot,
  contextAround,
  findBestWindow,
  findWorstWindow,
  windowStartingAt,
} from './windows.helpers.js';
import type { ChargingWindow, ChargingWindowResult, SearchRange, WindowDto } from './windows.types.js';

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
      searchRange: describeSearchRange(searchDates, searchSlots),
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
