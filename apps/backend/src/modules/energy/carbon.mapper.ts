import { IntegrationError } from '../../shared/errors/IntegrationError.js';
import { generationResponseSchema } from './carbon.schema.js';
import { FUELS, type Fuel } from './energy.constants.js';
import type { Slot } from './energy.types.js';

export function mapGenerationResponse(payload: unknown): Slot[] {
  const parsed = generationResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new IntegrationError('Carbon Intensity API returned an unexpected response', {
      cause: parsed.error,
    });
  }

  return parsed.data.data.map((slot) => {
    const fuels = Object.fromEntries(FUELS.map((fuel) => [fuel, 0])) as Record<Fuel, number>;
    for (const entry of slot.generationmix) {
      fuels[entry.fuel] = entry.perc;
    }
    return { from: new Date(slot.from), fuels };
  });
}
