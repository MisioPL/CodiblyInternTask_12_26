import { ukDateOf, ukDayStart, addUkDays, type UkDate } from '../../shared/time.js';
import { CLEAN_SOURCES, FUELS, SLOT_MINUTES, type Fuel } from './energy.constants.js';
import type { DayMix, EnergyMix, Slot } from './energy.types.js';

const MINUTE_MS = 60_000;

export function buildEnergyMix(slots: Slot[], dates: UkDate[]): EnergyMix {
  const days = dates.map((date) => buildDayMix(slots, date));
  return { days, cleanestDate: findCleanestDate(days) };
}

function buildDayMix(allSlots: Slot[], date: UkDate): DayMix {
  const slots = allSlots.filter((slot) => ukDateOf(slot.from) === date);
  const expectedSlots = countSlotsInDay(date);
  const base = { date, slots: slots.length, expectedSlots, complete: slots.length === expectedSlots };

  if (slots.length === 0) {
    return { ...base, mix: [], cleanShare: null };
  }

  const averages = Object.fromEntries(
    FUELS.map((fuel) => [fuel, sum(slots.map((slot) => slot.fuels[fuel])) / slots.length]),
  ) as Record<Fuel, number>;

  return {
    ...base,
    mix: FUELS.map((fuel) => ({ fuel, perc: round(averages[fuel]) })),
    cleanShare: round(sum(CLEAN_SOURCES.map((fuel) => averages[fuel]))),
  };
}

function findCleanestDate(days: DayMix[]): UkDate | null {
  let best: DayMix | null = null;
  for (const day of days) {
    if (day.cleanShare === null) continue;
    if (best === null || day.cleanShare > (best.cleanShare ?? -1)) best = day;
  }
  return best?.date ?? null;
}

// A UK day has 46, 48 or 50 half-hour slots around the clock changes.
export function countSlotsInDay(date: UkDate): number {
  const lengthMs = ukDayStart(addUkDays(date, 1)).getTime() - ukDayStart(date).getTime();
  return lengthMs / (SLOT_MINUTES * MINUTE_MS);
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

const REFRESH_DELAY_MS = MINUTE_MS;

// The provider publishes new data on the hour and half hour; wait a minute for it to appear.
export function nextRefreshAt(now: Date): Date {
  const slotMs = SLOT_MINUTES * MINUTE_MS;
  return new Date((Math.floor(now.getTime() / slotMs) + 1) * slotMs + REFRESH_DELAY_MS);
}
