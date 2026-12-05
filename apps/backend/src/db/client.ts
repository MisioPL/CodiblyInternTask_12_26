import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

// Neon suspends an idle database and wakes it on the first connection, which can take a few
// seconds. The wait for a connection is bounded explicitly: long enough to cover a wake-up, short
// enough that a database that is really down fails the request instead of hanging it.
export const CONNECTION_TIMEOUT_MS = 10_000;

// `connectionString` should point at the pooled connection (DATABASE_URL).
export function createPrismaClient(connectionString: string): PrismaClient {
  const adapter = new PrismaPg({ connectionString, connectionTimeoutMillis: CONNECTION_TIMEOUT_MS });
  return new PrismaClient({ adapter });
}

export type { PrismaClient };
