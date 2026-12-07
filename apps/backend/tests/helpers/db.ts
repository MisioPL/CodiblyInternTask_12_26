import pg from 'pg';
import { seedChargers } from '../../src/db/chargers.seed.js';
import { createPrismaClient, type PrismaClient } from '../../src/db/client.js';
import { postgresCodeOf } from '../../src/db/errors.js';

// Local Postgres from docker-compose.yml; CI provides its own through TEST_DATABASE_URL.
export const TEST_DATABASE_URL =
  process.env['TEST_DATABASE_URL'] ?? 'postgresql://ev:ev@localhost:5433/ev_test';

// A CHECK constraint failed (start on a half hour, whole-hour length, 1-6 h, end after start).
// The application never has to tell this one apart (the API validates first, so it would be a bug
// and stays a server error); the tests of the constraints do, to see that the table refuses it.
export const isCheckViolation = (error: unknown): boolean => postgresCodeOf(error) === '23514';

export function createTestPrisma(): PrismaClient {
  return createPrismaClient(TEST_DATABASE_URL);
}

export async function resetReservations(prisma: PrismaClient): Promise<void> {
  await prisma.reservation.deleteMany();
}

export async function prepareChargers(prisma: PrismaClient): Promise<void> {
  await seedChargers(prisma);
}

export async function withPgClient<T>(run: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}
