import type { DayMix, EnergyMix } from '../src/api/types';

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
