import { z } from 'zod';
import { chargingWindowQuerySchema } from '../windows/windows.schema.js';
import { MAX_PLAN_PARTS } from './plans.constants.js';

// A plan is asked for like a window (how long, from which sources) plus when it has to be ready
// and into how many parts it may be split. The first two rules live in one place: the window's.
export const chargingPlanQuerySchema = chargingWindowQuerySchema.extend({
  // When the car has to be charged. Without it the plan may use the whole forecast.
  readyBy: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .optional(),
  // The earliest moment the charging may start. Without it: the start of the search (the next half hour).
  from: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .optional(),
  // Only the chargers of this city. Without it the plan may use any city.
  city: z.string().trim().min(1).max(100).optional(),
  maxParts: z.coerce.number().int().min(1).max(MAX_PLAN_PARTS).default(MAX_PLAN_PARTS),
});

export type ChargingPlanQuery = z.infer<typeof chargingPlanQuerySchema>;
