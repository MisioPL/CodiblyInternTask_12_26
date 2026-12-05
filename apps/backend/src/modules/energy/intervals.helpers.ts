import { ukDateOf, type UkDate } from '../../shared/time.js';
import { CLEAN_SOURCES, FUELS, SLOT_MS, type Fuel } from './energy.constants.js';
import { TENTHS, scoreInTenths } from './energy.scoring.js';
import type { EnergyIntervals, Interval, IntervalFuel, Slot } from './energy.types.js';

export function buildIntervals(slots: Slot[], dates: UkDate[]): EnergyIntervals {
  const intervals = slots
    .filter((slot) => dates.includes(ukDateOf(slot.from)))
    .sort((a, b) => a.from.getTime() - b.from.getTime())
    .map(toInterval);
  return { dates, intervals };
}

function toInterval(slot: Slot): Interval {
  const cleanTotal = scoreInTenths(slot, CLEAN_SOURCES);

  return {
    from: slot.from.toISOString(),
    to: new Date(slot.from.getTime() + SLOT_MS).toISOString(),
    date: ukDateOf(slot.from),
    cleanShare: cleanTotal / TENTHS,
    fuels: FUELS.map((fuel) => toFuel(slot, fuel, cleanTotal)),
  };
}

function toFuel(slot: Slot, fuel: Fuel, cleanTotal: number): IntervalFuel {
  const perc = slot.fuels[fuel];
  if (!isClean(fuel)) return { fuel, perc };
  return { fuel, perc, shareOfClean: shareOfClean(Math.round(perc * TENTHS), cleanTotal) };
}

export function shareOfClean(sourceInTenths: number, cleanTotalInTenths: number): number | null {
  if (cleanTotalInTenths === 0) return null;
  return Math.round((sourceInTenths / cleanTotalInTenths) * 10_000) / 100;
}

function isClean(fuel: Fuel): boolean {
  return (CLEAN_SOURCES as readonly Fuel[]).includes(fuel);
}
