import { z } from 'zod';
import { DAY_MS } from '../../shared/time.js';
import { MAX_PLAN_PARTS } from '../plans/plans.constants.js';
import { MAX_CHARGING_HOURS, MIN_CHARGING_HOURS } from '../windows/windows.constants.js';
import { MAX_CALENDAR_DAYS, MIN_PLAN_PARTS, START_STEP_MS } from './reservations.constants.js';

const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const createReservationBodySchema = z.object({
  chargerId: z.uuid(),
  // The half hour is measured in absolute time, the same way the database checks it.
  start: instant.refine((date) => date.getTime() % START_STEP_MS === 0, {
    message: 'start must be on a full or a half hour',
  }),
  hours: z.number().int().min(MIN_CHARGING_HOURS).max(MAX_CHARGING_HOURS),
});

// A plan is a few reservations made together: it needs at least two parts to differ from one.
export const createReservationPlanBodySchema = z.object({
  parts: z.array(createReservationBodySchema).min(MIN_PLAN_PARTS).max(MAX_PLAN_PARTS),
});

export type CreateReservationPlanBody = z.infer<typeof createReservationPlanBodySchema>;
export type CreateReservationBody = z.infer<typeof createReservationBodySchema>;

// Piped in two stages: the range rules only run once both values are valid dates.
export const calendarQuerySchema = z.object({ from: instant, to: instant }).pipe(
  z
    .object({ from: z.date(), to: z.date() })
    .refine(({ from, to }) => to > from, { message: 'to must be after from', path: ['to'] })
    .refine(({ from, to }) => to.getTime() - from.getTime() <= MAX_CALENDAR_DAYS * DAY_MS, {
      message: `the range cannot be longer than ${MAX_CALENDAR_DAYS} days`,
      path: ['to'],
    }),
);

export const reservationIdParamsSchema = z.object({ id: z.uuid() });
