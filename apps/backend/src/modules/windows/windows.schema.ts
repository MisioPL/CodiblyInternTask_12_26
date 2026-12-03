import { z } from 'zod';
import { CLEAN_SOURCES } from '../energy/energy.constants.js';
import { MAX_CHARGING_HOURS, MIN_CHARGING_HOURS } from './windows.constants.js';

const sourcesParam = z
  .string()
  .transform((value) => value.split(',').map((source) => source.trim()))
  .pipe(z.array(z.enum(CLEAN_SOURCES)).min(1));

export const chargingWindowQuerySchema = z.object({
  hours: z.coerce.number().int().min(MIN_CHARGING_HOURS).max(MAX_CHARGING_HOURS),
  sources: sourcesParam
    .optional()
    .transform((requested) =>
      requested ? CLEAN_SOURCES.filter((source) => requested.includes(source)) : [...CLEAN_SOURCES],
    ),
});

export type ChargingWindowQuery = z.infer<typeof chargingWindowQuerySchema>;
