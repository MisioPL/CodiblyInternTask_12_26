import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/db/client.js';
import { PrismaChargersRepository } from '../../src/modules/chargers/chargers.repository.js';
import { createTestPrisma, prepareChargers } from '../helpers/db.js';

let prisma: PrismaClient;
let repository: PrismaChargersRepository;

beforeAll(async () => {
  prisma = createTestPrisma();
  repository = new PrismaChargersRepository(prisma);
  await prepareChargers(prisma);
});

afterAll(async () => {
  await prisma.charger.deleteMany({ where: { code: { startsWith: 'TEST-' } } });
  await prisma.$disconnect();
});

describe('PrismaChargersRepository', () => {
  it('returns the seeded chargers sorted by code', async () => {
    const chargers = await repository.findAll();

    expect(chargers.map((charger) => charger.code)).toEqual([
      'EDI-01',
      'EDI-02',
      'EDI-03',
      'EDI-04',
      'LON-01',
      'LON-02',
      'LON-03',
      'LON-04',
      'MAN-01',
      'MAN-02',
      'MAN-03',
      'MAN-04',
    ]);
  });

  it('returns only the public fields', async () => {
    const [first] = await repository.findAll();

    expect(Object.keys(first!).sort()).toEqual(['city', 'code', 'id', 'location', 'name']);
    expect(first!.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('includes a newly added charger in the right place', async () => {
    await prisma.charger.create({
      data: { code: 'TEST-00', name: 'Testowa', city: 'Test', location: 'Test' },
    });

    const codes = (await repository.findAll()).map((charger) => charger.code);

    expect(codes).toContain('TEST-00');
    expect(codes).toEqual([...codes].sort());
    await prisma.charger.delete({ where: { code: 'TEST-00' } });
    expect((await repository.findAll()).map((charger) => charger.code)).not.toContain('TEST-00');
  });

  it('does not allow two chargers with the same code', async () => {
    await expect(
      prisma.charger.create({ data: { code: 'LON-01', name: 'Duplikat', city: 'x', location: 'x' } }),
    ).rejects.toBeDefined();
  });
});
