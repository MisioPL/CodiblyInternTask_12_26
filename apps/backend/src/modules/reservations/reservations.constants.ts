import { HOUR_MS } from '../../shared/time.js';

export { MAX_CHARGING_HOURS, MIN_CHARGING_HOURS } from '../windows/windows.constants.js';

// Reservations start on the full or the half hour; their length is whole hours.
export const START_STEP_MS = HOUR_MS / 2;
export const MAX_CALENDAR_DAYS = 62;

// How far ahead a reservation may start. Keeps absurd dates out of the database.
export const MAX_RESERVATION_AHEAD_DAYS = 31;

// A reservation plan has two or three parts (one part is an ordinary reservation).
export { MAX_PLAN_PARTS } from '../plans/plans.constants.js';
export const MIN_PLAN_PARTS = 2;
