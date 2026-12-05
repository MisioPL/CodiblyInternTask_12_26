import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/db/client.js';
import { createTestPrisma, prepareChargers, resetReservations, withPgClient } from '../helpers/db.js';

const MIGRATION = readFileSync(
  new URL('../../prisma/migrations/20261207000000_uk_chargers/migration.sql', import.meta.url),
  'utf8',
);

let prisma: PrismaClient;

beforeAll(async () => {
  prisma = createTestPrisma();
  await prepareChargers(prisma);
});

afterAll(async () => {
  await resetReservations(prisma);
  await prisma.$disconnect();
});

// Everything runs in a transaction that is rolled back, so the shared test data stays as it was.
describe('migration that moves the sample chargers to the UK', () => {
  it('renames the old Polish chargers in place, so their reservations stay valid', async () => {
    const result = await withPgClient(async (client) => {
      await client.query('BEGIN');
      try {
        await client.query(
          `UPDATE chargers SET code = 'KRK-01', name = 'Ładowarka 1', city = 'Kraków', location = 'Kraków'
           WHERE code = 'LON-01'`,
        );
        await client.query(
          `UPDATE chargers SET code = 'WAW-02', name = 'Ładowarka 2', city = 'Warszawa', location = 'Warszawa'
           WHERE code = 'MAN-02'`,
        );
        await client.query(
          `INSERT INTO reservations (charger_id, user_id, starts_at, ends_at)
           SELECT id, 'u', '2026-12-20T10:00:00Z', '2026-12-20T12:00:00Z' FROM chargers WHERE code = 'KRK-01'`,
        );

        await client.query(MIGRATION);

        return await client.query(
          `SELECT c.code, c.name, c.city, c.location FROM reservations r JOIN chargers c ON c.id = r.charger_id`,
        );
      } finally {
        await client.query('ROLLBACK');
      }
    });

    expect(result.rows).toEqual([
      { code: 'LON-01', name: 'Charger 1', city: 'London', location: "London, King's Cross" },
    ]);
  });

  it('renames the other old chargers into Manchester', async () => {
    const result = await withPgClient(async (client) => {
      await client.query('BEGIN');
      try {
        await client.query(`UPDATE chargers SET code = 'WAW-02', city = 'Warszawa' WHERE code = 'MAN-02'`);
        await client.query(MIGRATION);
        return await client.query(`SELECT code, name, city, location FROM chargers WHERE code = 'MAN-02'`);
      } finally {
        await client.query('ROLLBACK');
      }
    });

    expect(result.rows).toEqual([
      { code: 'MAN-02', name: 'Charger 2', city: 'Manchester', location: 'Manchester, Piccadilly' },
    ]);
  });

  it('changes nothing on a database that already has the UK chargers', async () => {
    const before = await prisma.charger.findMany({ orderBy: { code: 'asc' } });

    await withPgClient(async (client) => {
      await client.query('BEGIN');
      try {
        await client.query(MIGRATION);
      } finally {
        await client.query('ROLLBACK');
      }
    });

    expect(await prisma.charger.findMany({ orderBy: { code: 'asc' } })).toEqual(before);
  });
});
