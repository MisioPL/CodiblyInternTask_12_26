import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MINE_PAGE_SIZE } from '../src/api/reservations';
import { CLEAN_FUELS, FUELS } from '../src/api/schemas';
import { MAX_PARTS } from '../src/features/charging-window/planInput';
import { MAX_RESERVATION_AHEAD_DAYS, START_STEP_MINUTES } from '../src/features/reservations/slot';
import { MAX_CHARGING_HOURS, MIN_CHARGING_HOURS } from '../src/lib/sources';
import { MINUTE_MS, SLOT_MS } from '../src/lib/time';

// The values the backend also has in its code (see shared/domain.json). The tests run from
// apps/frontend, so the file is two folders up.
const domain = JSON.parse(readFileSync(resolve(process.cwd(), '../../shared/domain.json'), 'utf8')) as Record<
  string,
  unknown
>;

describe('shared/domain.json', () => {
  it('has the limits of the frontend', () => {
    expect(domain).toMatchObject({
      minChargingHours: MIN_CHARGING_HOURS,
      maxChargingHours: MAX_CHARGING_HOURS,
      maxPlanParts: MAX_PARTS,
      maxReservationAheadDays: MAX_RESERVATION_AHEAD_DAYS,
      startStepMinutes: START_STEP_MINUTES,
      reservationsPageSize: MINE_PAGE_SIZE,
      slotMinutes: SLOT_MS / MINUTE_MS,
    });
  });

  it('has the fuels of the frontend, in the order they are shown, and the clean ones', () => {
    expect(domain.fuels).toEqual([...FUELS]);
    expect(domain.cleanFuels).toEqual([...CLEAN_FUELS]);
  });
});
