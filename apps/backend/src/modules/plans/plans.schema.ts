import { z } from 'zod';
import { CLEAN_SOURCES } from '../energy/energy.constants.js';
import { MAX_CHARGING_HOURS, MIN_CHARGING_HOURS } from '../windows/windows.constants.js';
import { MAX_PLAN_PARTS } from './plans.constants.js';

const sourcesParam = z
  .string()
  .transform((value) => value.split(',').map((source) => source.trim()))
  .pipe(z.array(z.enum(CLEAN_SOURCES)).min(1));

export const chargingPlanQuerySchema = z.object({
  hours: z.coerce.number().int().min(MIN_CHARGING_HOURS).max(MAX_CHARGING_HOURS),
  sources: sourcesParam
    .optional()
    .transform((requested) =>
      requested ? CLEAN_SOURCES.filter((source) => requested.includes(source)) : [...CLEAN_SOURCES],
    ),
  // When the car has to be charged. Without it the plan may use the whole forecast.
  readyBy: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .optional(),
  maxParts: z.coerce.number().int().min(1).max(MAX_PLAN_PARTS).default(MAX_PLAN_PARTS),
});

export type ChargingPlanQuery = z.infer<typeof chargingPlanQuerySchema>;
