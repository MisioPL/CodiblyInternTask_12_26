import type { PrismaClient } from '../generated/prisma/client.js';

export const CHARGERS = [
  { code: 'KRK-01', name: 'Ładowarka 1', city: 'Kraków', location: 'Kraków, Galeria Krakowska' },
  { code: 'KRK-02', name: 'Ładowarka 2', city: 'Kraków', location: 'Kraków, Galeria Krakowska' },
  { code: 'WAW-01', name: 'Ładowarka 1', city: 'Warszawa', location: 'Warszawa, Centrum Konferencyjne' },
  { code: 'WAW-02', name: 'Ładowarka 2', city: 'Warszawa', location: 'Warszawa, Centrum Konferencyjne' },
] as const;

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
