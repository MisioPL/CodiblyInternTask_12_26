import { z } from 'zod';

const timestamp = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid timestamp');

// The envelope is strict: without a `data` array there is nothing to work with. A slot is checked
// on its own (see the mapper), so that one damaged slot does not cost the whole forecast.
export const generationResponseSchema = z.object({ data: z.array(z.unknown()) });

// What is read from a slot: the start and the share of each fuel. The end (`to`) is not needed,
// as every slot is half an hour long. Fuels the provider adds later are ignored.
export const slotSchema = z.object({
  from: timestamp,
  generationmix: z.array(z.object({ fuel: z.string(), perc: z.number() })),
});
