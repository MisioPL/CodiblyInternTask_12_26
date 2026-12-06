import { z } from 'zod';
import { SLOT_MS } from '../src/lib/time';
import type {
  AvailableWindowResult,
  ChargingPlanResult,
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
    ties: [],
    comparison: {
      fromNow: { start: '2026-12-05T10:00:00.000Z', end: '2026-12-05T13:00:00.000Z', cleanShare: 40 },
      worst: { start: '2026-12-05T12:00:00.000Z', end: '2026-12-05T15:00:00.000Z', cleanShare: 20 },
    },
    ...overrides,
  };
}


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

// The ideal window is free on both chargers unless a test says otherwise.
export function makeAvailability(overrides: Partial<AvailableWindowResult> = {}): AvailableWindowResult {
  const window = { start: '2026-12-05T03:30:00.000Z', end: '2026-12-05T06:30:00.000Z', cleanShare: 66 };
  return {
    hours: 3,
    sources: ['wind', 'solar', 'hydro', 'nuclear', 'biomass'],
    searchRange: { until: '2026-12-06T00:00:00.000Z', complete: true },
    ideal: { ...window, available: true, chargerIds: ['c1', 'c2'] },
    bestAvailable: { ...window, chargerIds: ['c1', 'c2'] },
    idealShorter: null,
    ...overrides,
  };
}

// Wraps a fetch mock for the charging-window endpoint: the availability, plan and charger requests
// that the section makes next to it are answered here, so the mock only sees the window calls.
export function withAvailability(
  windowFetch: (url: string, init?: RequestInit) => Promise<Response>,
  availability: AvailableWindowResult = makeAvailability(),
  plan: ChargingPlanResult = makePlan(),
) {
  return (url: string, init?: RequestInit): Promise<Response> => {
    if (url.includes('/api/charging-window/available')) return Promise.resolve(jsonResponse(availability));
    if (url.includes('/api/charging-plan')) return Promise.resolve(jsonResponse(plan));
    if (url.endsWith('/api/chargers')) {
      return Promise.resolve(
        jsonResponse({
          chargers: [
            { id: 'c1', code: 'EV-01', name: 'Jeden', location: 'Londyn', city: 'Londyn' },
            { id: 'c2', code: 'EV-02', name: 'Dwa', location: 'Leeds', city: 'Leeds' },
          ],
        }),
      );
    }
    return windowFetch(url, init);
  };
}

// A plan search result. With no variants the panel only shows its controls, which keeps the
// tests of the window section independent of it.
export function makePlan(overrides: Partial<ChargingPlanResult> = {}): ChargingPlanResult {
  return {
    hours: 3,
    sources: ['biomass', 'nuclear', 'hydro', 'wind', 'solar'],
    maxParts: 3,
    readyBy: '2026-12-06T00:00:00.000Z',
    searchRange: { until: '2026-12-06T00:00:00.000Z', complete: true },
    variants: [],
    ...overrides,
  };
}

// A schema that accepts any response, for tests of the client that are about something else.
export const ANY = z.unknown();
