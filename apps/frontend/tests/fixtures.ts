import type {
  ChargingWindowResult,
  DayMix,
  EnergyIntervals,
  EnergyMix,
  Fuel,
  Interval,
} from '../src/api/types';

export function makeDay(overrides: Partial<DayMix> = {}): DayMix {
  return {
    date: '2026-12-03',
    mix: [
      { fuel: 'wind', perc: 30 },
      { fuel: 'gas', perc: 70 },
    ],
    cleanShare: 30,
    slots: 48,
    expectedSlots: 48,
    complete: true,
    ...overrides,
  };
}

export function makeEnergyMix(overrides: Partial<EnergyMix> = {}): EnergyMix {
  return {
    days: [
      makeDay({ date: '2026-12-03', cleanShare: 30 }),
      makeDay({ date: '2026-12-04', cleanShare: 60 }),
      makeDay({ date: '2026-12-05', cleanShare: 45, slots: 45, complete: false }),
    ],
    cleanestDate: '2026-12-04',
    ...overrides,
  };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function makeWindowResult(overrides: Partial<ChargingWindowResult> = {}): ChargingWindowResult {
  return {
    start: '2026-12-05T03:30:00.000Z',
    end: '2026-12-05T06:30:00.000Z',
    cleanShare: 66,
    hours: 3,
    sources: ['wind', 'solar', 'hydro', 'nuclear', 'biomass'],
    searchRange: { until: '2026-12-06T00:00:00.000Z', complete: true },
    context: [
      { from: '2026-12-04T21:30:00.000Z', cleanShare: 50 },
      { from: '2026-12-04T22:00:00.000Z', cleanShare: 55 },
      { from: '2026-12-05T03:30:00.000Z', cleanShare: 66 },
    ],
    comparison: {
      fromNow: { start: '2026-12-05T10:00:00.000Z', end: '2026-12-05T13:00:00.000Z', cleanShare: 40 },
      worst: { start: '2026-12-05T12:00:00.000Z', end: '2026-12-05T15:00:00.000Z', cleanShare: 20 },
    },
    ...overrides,
  };
}

const SLOT_MS = 30 * 60_000;

export function makeInterval(
  from: string,
  date: string,
  perc: Partial<Record<Fuel, number>> = {},
): Interval {
  const wind = perc.wind ?? 20;
  const solar = perc.solar ?? 10;
  return {
    from,
    to: new Date(Date.parse(from) + SLOT_MS).toISOString(),
    date,
    cleanShare: wind + solar,
    fuels: [
      { fuel: 'wind', perc: wind, shareOfClean: (wind / (wind + solar)) * 100 },
      { fuel: 'solar', perc: solar, shareOfClean: (solar / (wind + solar)) * 100 },
      { fuel: 'gas', perc: 100 - wind - solar },
    ],
  };
}

export function makeIntervals(): EnergyIntervals {
  return {
    dates: ['2026-12-04', '2026-12-05'],
    intervals: [
      makeInterval('2026-12-04T23:00:00.000Z', '2026-12-04', { wind: 10, solar: 0 }),
      makeInterval('2026-12-04T23:30:00.000Z', '2026-12-04', { wind: 30, solar: 0 }),
      makeInterval('2026-12-05T00:00:00.000Z', '2026-12-05', { wind: 20, solar: 10 }),
    ],
  };
}
