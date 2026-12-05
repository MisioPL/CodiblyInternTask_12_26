export { MAX_CHARGING_HOURS, MIN_CHARGING_HOURS } from '../windows/windows.constants.js';

export const HOUR_MS = 60 * 60_000;
// Reservations start on the full or the half hour; their length is whole hours.
export const START_STEP_MS = HOUR_MS / 2;
export const MAX_CALENDAR_DAYS = 62;

// How far ahead a reservation may start. Keeps absurd dates out of the database.
export const MAX_RESERVATION_AHEAD_DAYS = 31;
export const DAY_MS = 24 * HOUR_MS;
