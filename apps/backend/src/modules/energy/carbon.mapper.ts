import { IntegrationError } from '../../shared/errors/IntegrationError.js';
import { logger } from '../../shared/logger.js';
import { generationResponseSchema, slotSchema } from './carbon.schema.js';
import { FUELS, SLOT_MS, type Fuel } from './energy.constants.js';
import { TENTHS } from './energy.scoring.js';
import type { Slot } from './energy.types.js';

const KNOWN_FUELS: ReadonlySet<string> = new Set(FUELS);

// A damaged slot (bad time, a time off the half-hour grid, a known fuel missing or repeated, a share
// outside 0-100) is left out, and so is a second slot for a time that already has one (the first
// one wins). The rest of the forecast is used: days with missing slots are reported as incomplete.
// A response in which not a single slot is usable is an error.
export function mapGenerationResponse(payload: unknown): Slot[] {
  const envelope = generationResponseSchema.safeParse(payload);
  if (!envelope.success) {
    throw new IntegrationError('Carbon Intensity API returned an unexpected response', {
      cause: envelope.error,
    });
  }

  const seen = new Set<number>();
  const slots = envelope.data.data.flatMap((raw) => {
    const slot = toSlot(raw);
    if (!slot || seen.has(slot.from.getTime())) return [];
    seen.add(slot.from.getTime());
    return [slot];
  });
  const skipped = envelope.data.data.length - slots.length;
  if (skipped > 0 && slots.length === 0) {
    throw new IntegrationError('Carbon Intensity API returned no usable slot');
  }
  if (skipped > 0) logger.warn(`Carbon Intensity API: ${skipped} unusable slots left out`);
  return slots;
}

function toSlot(raw: unknown): Slot | null {
  const parsed = slotSchema.safeParse(raw);
  if (!parsed.success) return null;

  const found = new Map<string, number>();
  for (const { fuel, perc } of parsed.data.generationmix) {
    if (!KNOWN_FUELS.has(fuel)) continue;
    if (found.has(fuel) || perc < 0 || perc > 100) return null;
    // One decimal place, as the provider reports it: every consumer then works on the same numbers.
    found.set(fuel, Math.round(perc * TENTHS) / TENTHS);
  }
  if (found.size !== FUELS.length) return null;

  const fuels = Object.fromEntries(found) as Record<Fuel, number>;
  const from = new Date(parsed.data.from);
  if (from.getTime() % SLOT_MS !== 0) return null;
  return { from, fuels };
}
