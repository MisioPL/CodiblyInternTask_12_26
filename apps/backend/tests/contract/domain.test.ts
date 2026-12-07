import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLEAN_SOURCES, FUELS, SLOT_MINUTES } from '../../src/modules/energy/energy.constants.js';
import { MAX_PLAN_PARTS } from '../../src/modules/plans/plans.constants.js';
import { MAX_CHARGING_HOURS, MIN_CHARGING_HOURS } from '../../src/modules/windows/windows.constants.js';
import {
  DEFAULT_PAGE_SIZE,
  MAX_RESERVATION_AHEAD_DAYS,
  START_STEP_MS,
} from '../../src/modules/reservations/reservations.constants.js';
import { MINUTE_MS } from '../../src/shared/time.js';

// The values the frontend also has in its code (see shared/domain.json).
const domain = JSON.parse(
  readFileSync(new URL('../../../../shared/domain.json', import.meta.url), 'utf8'),
) as Record<string, unknown>;

describe('shared/domain.json', () => {
  it('has the limits of the backend', () => {
    expect(domain).toMatchObject({
      minChargingHours: MIN_CHARGING_HOURS,
      maxChargingHours: MAX_CHARGING_HOURS,
      maxPlanParts: MAX_PLAN_PARTS,
      maxReservationAheadDays: MAX_RESERVATION_AHEAD_DAYS,
      startStepMinutes: START_STEP_MS / MINUTE_MS,
      reservationsPageSize: DEFAULT_PAGE_SIZE,
      slotMinutes: SLOT_MINUTES,
    });
  });

  it('has the same fuels, and the same clean ones, as the backend (the order is for display)', () => {
    expect([...(domain.fuels as string[])].sort()).toEqual([...FUELS].sort());
    expect([...(domain.cleanFuels as string[])].sort()).toEqual([...CLEAN_SOURCES].sort());
  });
});
