import { z } from 'zod';
import { FUELS } from './energy.constants.js';

const timestamp = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid timestamp');

const slotSchema = z.object({
  from: timestamp,
  to: timestamp,
  generationmix: z
    .array(z.object({ fuel: z.enum(FUELS), perc: z.number().min(0).max(100) }))
    .refine((mix) => new Set(mix.map((entry) => entry.fuel)).size === FUELS.length, {
      message: 'Generation mix must contain every fuel exactly once',
    }),
});

export const generationResponseSchema = z.object({ data: z.array(slotSchema) });

export type GenerationResponse = z.infer<typeof generationResponseSchema>;
