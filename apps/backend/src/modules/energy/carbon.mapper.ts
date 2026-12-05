import { IntegrationError } from '../../shared/errors/IntegrationError.js';
import { logger } from '../../shared/logger.js';
import { generationResponseSchema, slotSchema } from './carbon.schema.js';
import { FUELS, type Fuel } from './energy.constants.js';
import type { Slot } from './energy.types.js';

const KNOWN_FUELS: ReadonlySet<string> = new Set(FUELS);

// A damaged slot (bad time, a known fuel missing or repeated, a share outside 0-100) is left out
// and the rest of the forecast is used: days with missing slots are reported as incomplete. A
// response in which not a single slot is usable is an error.
export function mapGenerationResponse(payload: unknown): Slot[] {
  const envelope = generationResponseSchema.safeParse(payload);
  if (!envelope.success) {
    throw new IntegrationError('Carbon Intensity API returned an unexpected response', {
      cause: envelope.error,
    });
  }

  const slots = envelope.data.data.flatMap((raw) => toSlot(raw) ?? []);
  const skipped = envelope.data.data.length - slots.length;
  if (skipped > 0 && slots.length === 0) {
    throw new IntegrationError('Carbon Intensity API returned no usable slot');
  }
  if (skipped > 0) logger.warn(`Carbon Intensity API: ${skipped} damaged slots left out`);
  return slots;
}

function toSlot(raw: unknown): Slot | null {
  const parsed = slotSchema.safeParse(raw);
  if (!parsed.success) return null;

  const found = new Map<string, number>();
  for (const { fuel, perc } of parsed.data.generationmix) {
    if (!KNOWN_FUELS.has(fuel)) continue;
    if (found.has(fuel) || perc < 0 || perc > 100) return null;
    found.set(fuel, perc);
  }
  if (found.size !== FUELS.length) return null;

  const fuels = Object.fromEntries(found) as Record<Fuel, number>;
  return { from: new Date(parsed.data.from), fuels };
}
