import { randomUUID } from 'node:crypto';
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
    const created = await book(USER_A, 'LON-01', at(10), at(12));

    expect(created).toMatchObject({
      userId: USER_A,
      planId: null,
      startsAt: at(10),
      endsAt: at(12),
      charger: { code: 'LON-01', name: 'Charger 1', location: "London, King's Cross" },
    });
    expect(created.createdAt).toBeInstanceOf(Date);
  });

  it('finds only the user’s reservations, earliest first', async () => {
    await book(USER_A, 'LON-01', at(14), at(15));
    await book(USER_B, 'LON-02', at(9), at(10));
    await book(USER_A, 'MAN-01', at(8), at(10));

    const { records, total } = await repository.findByUser(USER_A, { limit: 50, offset: 0 });

    expect(records.map((row) => row.startsAt)).toEqual([at(8), at(14)]);
    expect(records.every((row) => row.userId === USER_A)).toBe(true);
    expect(total).toBe(2);
  });

  it('returns nothing for a user without reservations', async () => {
    expect(await repository.findByUser(USER_A, { limit: 50, offset: 0 })).toEqual({
      records: [],
      total: 0,
      planParts: [],
    });
  });

  it('returns one page and the number of all the user’s reservations', async () => {
    await book(USER_A, 'LON-01', at(8), at(9));
    await book(USER_A, 'LON-01', at(10), at(11));
    await book(USER_A, 'LON-01', at(12), at(13));
    await book(USER_B, 'LON-02', at(8), at(9));

    const second = await repository.findByUser(USER_A, { limit: 1, offset: 1 });

    expect(second.records.map((row) => row.startsAt)).toEqual([at(10)]);
    expect(second.total).toBe(3);
    expect((await repository.findByUser(USER_A, { limit: 5, offset: 3 })).records).toEqual([]);
  });

  it('brings every part of the plans on the page, also the ones past its edge', async () => {
    const planId = randomUUID();
    const parts = await repository.createPlan(planId, [
      { chargerId: chargerIds['LON-01']!, userId: USER_A, startsAt: at(8), endsAt: at(9) },
      { chargerId: chargerIds['LON-01']!, userId: USER_A, startsAt: at(12), endsAt: at(13) },
    ]);
    await book(USER_A, 'LON-02', at(10), at(11));

    // The page holds only the first part of the plan, yet both parts are there to be numbered.
    const page = await repository.findByUser(USER_A, { limit: 1, offset: 0 });

    expect(page.records.map((row) => row.id)).toEqual([parts[0]!.id]);
    expect(page.planParts.map((part) => part.id).sort()).toEqual(parts.map((part) => part.id).sort());
  });

  it('leaves out the plans that are not on the page and the parts of other users', async () => {
    const planId = randomUUID();
    await repository.createPlan(planId, [
      { chargerId: chargerIds['LON-01']!, userId: USER_A, startsAt: at(8), endsAt: at(9) },
      { chargerId: chargerIds['LON-01']!, userId: USER_A, startsAt: at(12), endsAt: at(13) },
    ]);
    await book(USER_A, 'LON-02', at(5), at(6));

    const page = await repository.findByUser(USER_A, { limit: 1, offset: 0 });

    expect(page.records).toHaveLength(1);
    expect(page.planParts).toEqual([]);
    expect((await repository.findByUser(USER_B, { limit: 5, offset: 0 })).planParts).toEqual([]);
  });

  describe('findOverlapping', () => {
    beforeEach(async () => {
      await book(USER_A, 'LON-01', at(10), at(12));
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
      await book(USER_B, 'LON-02', at(8), at(11));

      const found = await repository.findOverlapping(at(0), at(23));

      expect(found.map((row) => row.userId)).toEqual([USER_B, USER_A]);
    });
  });

  describe('cancelOwned', () => {
    const before = new Date(at(1));

    it('deletes the user’s reservation and says so', async () => {
      const created = await book(USER_A, 'LON-01', at(10), at(12));

      expect(await repository.cancelOwned(created.id, USER_A, before)).toBe('cancelled');
      expect(await prisma.reservation.count()).toBe(0);
    });

    it('does not delete somebody else’s reservation', async () => {
      const created = await book(USER_A, 'LON-01', at(10), at(12));

      expect(await repository.cancelOwned(created.id, USER_B, before)).toBe('not-found');
      expect(await prisma.reservation.count()).toBe(1);
    });

    it('says not-found for an id that does not exist', async () => {
      expect(await repository.cancelOwned('99999999-9999-4999-8999-999999999999', USER_A, before)).toBe(
        'not-found',
      );
    });

    it('keeps a reservation that has begun, and one that is over', async () => {
      const running = await book(USER_A, 'LON-01', at(10), at(12));
      const over = await book(USER_A, 'LON-02', at(6), at(8));
      const now = new Date(at(11));

      expect(await repository.cancelOwned(running.id, USER_A, now)).toBe('started');
      expect(await repository.cancelOwned(over.id, USER_A, now)).toBe('started');
      expect(await prisma.reservation.count()).toBe(2);
    });

    it('treats a reservation that starts at this very moment as begun', async () => {
      const created = await book(USER_A, 'LON-01', at(10), at(12));

      expect(await repository.cancelOwned(created.id, USER_A, new Date(at(10)))).toBe('started');
    });

    it('deletes only the chosen reservation', async () => {
      const first = await book(USER_A, 'LON-01', at(10), at(12));
      await book(USER_A, 'LON-01', at(14), at(16));

      await repository.cancelOwned(first.id, USER_A, before);

      expect((await prisma.reservation.findMany()).map((row) => row.startsAt)).toEqual([at(14)]);
    });

    it('lets only one of two cancellations that arrive together succeed', async () => {
      const created = await book(USER_A, 'LON-01', at(10), at(12));

      const outcomes = await Promise.all([
        repository.cancelOwned(created.id, USER_A, before),
        repository.cancelOwned(created.id, USER_A, before),
      ]);

      expect(outcomes.filter((outcome) => outcome === 'cancelled')).toHaveLength(1);
      expect(outcomes.filter((outcome) => outcome === 'not-found')).toHaveLength(1);
    });
  });

  describe('the quota of reservations that have not ended', () => {
    const now = at(9, 1);
    const quota = { maxActive: 3, now };
    const row = (userId: string, code: string, day: number) => ({
      chargerId: chargerIds[code]!,
      userId,
      startsAt: at(10, day),
      endsAt: at(11, day),
    });

    it('refuses what goes over the quota and keeps what was saved', async () => {
      for (const day of [2, 3, 4]) await repository.create(row(USER_A, 'LON-01', day), quota);

      await expect(repository.create(row(USER_A, 'LON-01', 5), quota)).rejects.toMatchObject({
        code: 'TOO_MANY_RESERVATIONS',
      });

      expect(await prisma.reservation.count()).toBe(3);
    });

    it('does not count what has ended or what belongs to somebody else', async () => {
      await repository.create({ ...row(USER_A, 'LON-01', 1), startsAt: at(5, 1), endsAt: at(6, 1) });
      await repository.create(row(USER_B, 'LON-02', 2));
      await repository.create(row(USER_B, 'LON-02', 3));
      await repository.create(row(USER_B, 'LON-02', 4));

      await expect(repository.create(row(USER_A, 'LON-01', 2), quota)).resolves.toBeTruthy();
    });

    it('counts all the parts of a plan and saves none of them when it would go over', async () => {
      await repository.create(row(USER_A, 'LON-01', 2), quota);
      await repository.create(row(USER_A, 'LON-01', 3), quota);

      await expect(
        repository.createPlan(randomUUID(), [row(USER_A, 'LON-01', 4), row(USER_A, 'LON-01', 5)], quota),
      ).rejects.toMatchObject({ code: 'TOO_MANY_RESERVATIONS' });

      expect(await prisma.reservation.count()).toBe(2);
    });

    it('lets only the allowed number through when requests arrive together', async () => {
      const results = await Promise.allSettled(
        [2, 3, 4, 5, 6, 7].map((day) => repository.create(row(USER_A, 'LON-01', day), quota)),
      );

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(3);
      expect(await prisma.reservation.count()).toBe(3);
    });
  });
});
