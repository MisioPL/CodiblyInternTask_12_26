import { HOUR_MS } from '../../shared/time.js';

// Reservations start on the full or the half hour; their length is whole hours.
export const START_STEP_MS = HOUR_MS / 2;
export const MAX_CALENDAR_DAYS = 62;

// How far ahead a reservation may start. Keeps absurd dates out of the database.
export const MAX_RESERVATION_AHEAD_DAYS = 31;

// How many reservations (parts of plans included) one user can hold that have not ended yet.
// It stops one browser (or one mistake) from taking many chargers; it is not a defence against
// abuse, because anonymous identities are free (the rate limit per address is what slows that down).
export const MAX_ACTIVE_RESERVATIONS = 10;

// A reservation plan has two or three parts (one part is an ordinary reservation).
export const MIN_PLAN_PARTS = 2;

// The list of a user's reservations comes in pages of at most this many.
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;
