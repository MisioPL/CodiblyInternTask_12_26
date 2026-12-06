import { z } from 'zod';

// What the server sends, checked when it arrives. The types the rest of the app uses are taken
// from these schemas (see types.ts), so a response and its type cannot drift apart. Fields the
// server adds later are ignored; a missing or mistyped one is an error.

// The fuels in the order they are shown, and which of them count as clean energy. The one list
// of fuels in the app: everything else is derived from it.
export const CLEAN_FUELS = ['wind', 'solar', 'hydro', 'nuclear', 'biomass'] as const;
export const FUELS = [...CLEAN_FUELS, 'gas', 'coal', 'imports', 'other'] as const;
const fuel = z.enum(FUELS);
const cleanSource = z.enum(CLEAN_FUELS);

export const energyMixSchema = z.object({
  days: z.array(
    z.object({
      date: z.string(),
      mix: z.array(z.object({ fuel, perc: z.number() })),
      cleanShare: z.number().nullable(),
      slots: z.number(),
      expectedSlots: z.number(),
      complete: z.boolean(),
    }),
  ),
  cleanestDate: z.string().nullable(),
});

export const energyIntervalsSchema = z.object({
  dates: z.array(z.string()),
  intervals: z.array(
    z.object({
      from: z.string(),
      to: z.string(),
      date: z.string(),
      cleanShare: z.number(),
      fuels: z.array(z.object({ fuel, perc: z.number(), shareOfClean: z.number().nullable().optional() })),
    }),
  ),
});

const window = z.object({ start: z.string(), end: z.string(), cleanShare: z.number() });
const searchRange = z.object({ until: z.string(), complete: z.boolean() });

export const chargingWindowSchema = window.extend({
  hours: z.number(),
  sources: z.array(cleanSource),
  searchRange,
  context: z.array(z.object({ from: z.string(), cleanShare: z.number() })),
  ties: z.array(window),
  comparison: z.object({ fromNow: window.nullable(), worst: window }),
});

const chargerSummary = z.object({ code: z.string(), name: z.string(), location: z.string() });

export const chargersSchema = z.object({
  chargers: z.array(chargerSummary.extend({ id: z.string(), city: z.string() })),
});

const reservation = z.object({
  id: z.string(),
  chargerId: z.string(),
  charger: chargerSummary,
  start: z.string(),
  end: z.string(),
  hours: z.number(),
  planId: z.string().nullable(),
  // Which part of its plan this is, in time order; null outside a plan.
  plan: z.object({ part: z.number(), total: z.number() }).nullable(),
  createdAt: z.string(),
});

export const anonymousSchema = z.object({ token: z.string() });
export const reservationSchema = reservation;
// One page of the user's reservations; `total` counts all of them.
export const reservationsSchema = z.object({
  reservations: z.array(reservation),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});

export const calendarSchema = z.object({
  reservations: z.array(
    z.object({
      id: z.string().optional(),
      chargerId: z.string(),
      start: z.string(),
      end: z.string(),
      mine: z.boolean(),
    }),
  ),
});

const availableWindow = window.extend({ chargerIds: z.array(z.string()) });

export const availableWindowSchema = z.object({
  hours: z.number(),
  sources: z.array(cleanSource),
  searchRange,
  ideal: availableWindow.extend({ available: z.boolean() }),
  bestAvailable: availableWindow.nullable(),
  idealShorter: availableWindow.extend({ hours: z.number() }).nullable(),
});

export const chargingPlanSchema = z.object({
  hours: z.number(),
  sources: z.array(cleanSource),
  maxParts: z.number(),
  readyBy: z.string(),
  searchRange,
  variants: z.array(
    z.object({
      kind: z.enum(['CONTINUOUS', 'WITH_BREAKS', 'WITH_CHARGER_CHANGE']),
      cleanShare: z.number(),
      city: z.string(),
      parts: z.array(
        z.object({
          start: z.string(),
          end: z.string(),
          hours: z.number(),
          chargerId: z.string(),
          cleanShare: z.number(),
        }),
      ),
    }),
  ),
});

export const reservationPlanResultSchema = z.object({
  planId: z.string(),
  hours: z.number(),
  reservations: z.array(reservation),
});

// The body of an error answer, the same for every error of the API.
export const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
});

export const sessionSchema = z.object({ login: z.string(), token: z.string() });

// A suggestion comes inside the details of a 409 error, not as a response of its own.
export const suggestionSchema = z.object({
  kind: z.enum(['NEAREST_FREE_SLOT', 'OTHER_CHARGER']),
  chargerId: z.string(),
  charger: chargerSummary,
  start: z.string(),
  end: z.string(),
});
