import { z } from 'zod';
import {
  HOUR_MS,
  MAX_CALENDAR_DAYS,
  MAX_CHARGING_HOURS,
  MIN_CHARGING_HOURS,
} from './reservations.constants.js';

const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const createReservationBodySchema = z.object({
  chargerId: z.uuid(),
  // Whole hours are measured in absolute time, the same way the database checks them.
  start: instant.refine((date) => date.getTime() % HOUR_MS === 0, {
    message: 'start must be on a full hour',
  }),
  hours: z.number().int().min(MIN_CHARGING_HOURS).max(MAX_CHARGING_HOURS),
});

export type CreateReservationBody = z.infer<typeof createReservationBodySchema>;

export const calendarQuerySchema = z
  .object({ from: instant, to: instant })
  .refine(({ from, to }) => to > from, { message: 'to must be after from', path: ['to'] })
  .refine(({ from, to }) => to.getTime() - from.getTime() <= MAX_CALENDAR_DAYS * 24 * HOUR_MS, {
    message: `the range cannot be longer than ${MAX_CALENDAR_DAYS} days`,
    path: ['to'],
  });

export const reservationIdParamsSchema = z.object({ id: z.uuid() });
