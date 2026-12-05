import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/db/client.js';
import { PrismaReservationsRepository } from '../../src/modules/reservations/reservations.repository.js';
import { createTestPrisma, prepareChargers, resetReservations } from '../helpers/db.js';
import { USER_A, USER_B } from '../helpers/memoryReservations.js';

let prisma: PrismaClient;
let repository: PrismaReservationsRepository;
let chargerIds: Record<string, string>;

const at = (hour: number, day = 20) => new Date(Date.UTC(2026, 11, day, hour));
const book = (userId: string, code: string, start: Date, end: Date) =>
  repository.create({ chargerId: chargerIds[code]!, userId, startsAt: start, endsAt: end });

beforeAll(async () => {
  prisma = createTestPrisma();
  repository = new PrismaReservationsRepository(prisma);
  await prepareChargers(prisma);
  const chargers = await prisma.charger.findMany();
  chargerIds = Object.fromEntries(chargers.map((charger) => [charger.code, charger.id]));
});

beforeEach(async () => {
  await resetReservations(prisma);
});

afterAll(async () => {
  await resetReservations(prisma);
  await prisma.$disconnect();
});

describe('PrismaReservationsRepository', () => {
  it('creates a reservation and returns it with the charger details', async () => {
    const created = await book(USER_A, 'KRK-01', at(10), at(12));

    expect(created).toMatchObject({
      userId: USER_A,
      planId: null,
      startsAt: at(10),
      endsAt: at(12),
      charger: { code: 'KRK-01', name: 'Ładowarka 1', location: 'Kraków, Galeria Krakowska' },
    });
    expect(created.createdAt).toBeInstanceOf(Date);
  });

  it('finds only the user’s reservations, earliest first', async () => {
    await book(USER_A, 'KRK-01', at(14), at(15));
    await book(USER_B, 'KRK-02', at(9), at(10));
    await book(USER_A, 'WAW-01', at(8), at(10));

    const mine = await repository.findByUser(USER_A);

    expect(mine.map((row) => row.startsAt)).toEqual([at(8), at(14)]);
    expect(mine.every((row) => row.userId === USER_A)).toBe(true);
  });

  it('returns nothing for a user without reservations', async () => {
    expect(await repository.findByUser(USER_A)).toEqual([]);
  });

  describe('findOverlapping', () => {
    beforeEach(async () => {
      await book(USER_A, 'KRK-01', at(10), at(12));
    });

    it.each([
      ['covers it', 9, 13],
      ['starts inside it', 11, 15],
      ['ends inside it', 6, 11],
      ['lies inside it', 10, 12],
    ])('includes a range that %s', async (_name, from, to) => {
      expect(await repository.findOverlapping(at(from), at(to))).toHaveLength(1);
    });

    it.each([
      ['ends where it starts', 6, 10],
      ['starts where it ends', 12, 15],
      ['is entirely before', 1, 5],
      ['is entirely after', 14, 20],
    ])('leaves out a range that %s', async (_name, from, to) => {
      expect(await repository.findOverlapping(at(from), at(to))).toHaveLength(0);
    });

    it('returns everyone’s reservations, earliest first', async () => {
      await book(USER_B, 'KRK-02', at(8), at(11));

      const found = await repository.findOverlapping(at(0), at(23));

      expect(found.map((row) => row.userId)).toEqual([USER_B, USER_A]);
    });
  });

  describe('deleteOwned', () => {
    it('deletes the user’s reservation and says so', async () => {
      const created = await book(USER_A, 'KRK-01', at(10), at(12));

      expect(await repository.deleteOwned(created.id, USER_A)).toBe(true);
      expect(await prisma.reservation.count()).toBe(0);
    });

    it('does not delete somebody else’s reservation', async () => {
      const created = await book(USER_A, 'KRK-01', at(10), at(12));

      expect(await repository.deleteOwned(created.id, USER_B)).toBe(false);
      expect(await prisma.reservation.count()).toBe(1);
    });

    it('returns false for an id that does not exist', async () => {
      expect(await repository.deleteOwned('99999999-9999-4999-8999-999999999999', USER_A)).toBe(false);
    });

    it('deletes only the chosen reservation', async () => {
      const first = await book(USER_A, 'KRK-01', at(10), at(12));
      await book(USER_A, 'KRK-01', at(14), at(16));

      await repository.deleteOwned(first.id, USER_A);

      expect((await prisma.reservation.findMany()).map((row) => row.startsAt)).toEqual([at(14)]);
    });
  });
});
