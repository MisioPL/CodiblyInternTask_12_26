import 'dotenv/config';
import { createPrismaClient } from './client.js';
import { seedChargers } from './chargers.seed.js';

const connectionString = process.env['DATABASE_URL'];
if (!connectionString) {
  throw new Error('DATABASE_URL is required to seed the database');
}

const prisma = createPrismaClient(connectionString);
try {
  const count = await seedChargers(prisma);
  console.log(`Seeded ${count} chargers`);
} finally {
  await prisma.$disconnect();
}
