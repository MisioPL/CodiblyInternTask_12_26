import type { PrismaClient } from '../generated/prisma/client.js';

const SITES = [
  { prefix: 'LON', city: 'London', location: "London, King's Cross" },
  { prefix: 'MAN', city: 'Manchester', location: 'Manchester, Piccadilly' },
  { prefix: 'EDI', city: 'Edinburgh', location: 'Edinburgh, Waverley' },
] as const;

const CHARGERS_PER_SITE = 4;

// Three cities with four chargers each: LON-01 … LON-04, MAN-01 … MAN-04, EDI-01 … EDI-04.
export const CHARGERS = SITES.flatMap(({ prefix, city, location }) =>
  Array.from({ length: CHARGERS_PER_SITE }, (_, index) => ({
    code: `${prefix}-${String(index + 1).padStart(2, '0')}`,
    name: `Charger ${index + 1}`,
    city,
    location,
  })),
);

// Idempotent: safe to run on every deploy, matches chargers by their unique code.
export async function seedChargers(prisma: PrismaClient): Promise<number> {
  for (const charger of CHARGERS) {
    await prisma.charger.upsert({
      where: { code: charger.code },
      update: { name: charger.name, city: charger.city, location: charger.location },
      create: charger,
    });
  }
  return CHARGERS.length;
}
