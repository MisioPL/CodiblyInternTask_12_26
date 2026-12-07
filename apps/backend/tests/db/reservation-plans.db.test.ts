import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../../src/db/client.js';
import { PrismaChargersRepository } from '../../src/modules/chargers/chargers.repository.js';
import { PrismaReservationsRepository } from '../../src/modules/reservations/reservations.repository.js';
import { bearer, buildApp } from '../helpers/app.js';
import { createTestPrisma, prepareChargers, resetReservations } from '../helpers/db.js';
import { USER_A, USER_B } from '../helpers/memoryReservations.js';

// Plans on a real Postgres: the transaction and the exclusion constraint decide, not mocks.
// "Now" in the test app is 2026-12-03T10:00Z, so 2026-12-10 is inside the 31 days.
let prisma: PrismaClient;
let repository: PrismaReservationsRepository;
let app: ReturnType<typeof buildApp>;
let ids: Record<string, string>;

const at = (hour: number, day = 10) =>
  `2026-12-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00Z`;
const part = (code: string, hour: number, hours = 2, day = 10) => ({
  chargerId: ids[code]!,
  start: at(hour, day),
  hours,
});
const bookPlan = (user: string, parts: unknown[]) =>
  request(app).post('/api/reservation-plans').set('Authorization', bearer(user)).send({ parts });
const rows = () => prisma.reservation.findMany({ orderBy: { startsAt: 'asc' } });

beforeAll(async () => {
  prisma = createTestPrisma();
  await prepareChargers(prisma);
  repository = new PrismaReservationsRepository(prisma);
  app = buildApp(undefined, undefined, {
    chargers: new PrismaChargersRepository(prisma),
    reservations: repository,
  });
  ids = Object.fromEntries((await prisma.charger.findMany()).map((charger) => [charger.code, charger.id]));
});

beforeEach(async () => {
  await resetReservations(prisma);
});

afterAll(async () => {
  await resetReservations(prisma);
  await prisma.$disconnect();
});

describe('plans on a real database', () => {
  it('stores every part with the same plan id', async () => {
    const res = await bookPlan(USER_A, [part('LON-01', 10), part('LON-02', 14)]);

    expect(res.status).toBe(201);
    const stored = await rows();
    expect(stored).toHaveLength(2);
    expect(new Set(stored.map((row) => row.planId))).toEqual(new Set([res.body.planId]));
    expect(stored.map((row) => row.userId)).toEqual([USER_A, USER_A]);
    expect(stored.map((row) => row.startsAt.toISOString())).toEqual([
      at(10).replace('Z', '.000Z'),
      at(14).replace('Z', '.000Z'),
    ]);
  });

  it('shows the plan in the list of the user and in the calendar', async () => {
    await bookPlan(USER_A, [part('LON-01', 10), part('LON-02', 14)]);

    const list = await request(app).get('/api/reservations').set('Authorization', bearer(USER_A));
    const calendar = await request(app)
      .get('/api/reservations/calendar?from=2026-12-10T00:00:00Z&to=2026-12-11T00:00:00Z')
      .set('Authorization', bearer(USER_A));

    expect(list.body.reservations).toHaveLength(2);
    expect(list.body.reservations[0].charger.code).toBe('LON-01');
    expect(calendar.body.reservations.map((entry: { mine: boolean }) => entry.mine)).toEqual([true, true]);
  });

  it('saves nothing when the last part is taken', async () => {
    await request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(USER_B))
      .send({ chargerId: ids['LON-02'], start: at(13), hours: 2 });

    const res = await bookPlan(USER_A, [part('LON-01', 10), part('LON-02', 14)]);

    expect(res.status).toBe(409);
    expect(res.body.details.parts).toEqual([1]);
    expect(await rows()).toHaveLength(1);
  });

  it('saves nothing when the first part is taken', async () => {
    await request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(USER_B))
      .send({ chargerId: ids['LON-01'], start: at(9), hours: 2 });

    const res = await bookPlan(USER_A, [part('LON-01', 10), part('LON-02', 14)]);

    expect(res.status).toBe(409);
    expect(res.body.details.parts).toEqual([0]);
    expect(await rows()).toHaveLength(1);
  });

  it('allows a plan right next to an existing reservation', async () => {
    await request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(USER_B))
      .send({ chargerId: ids['LON-01'], start: at(8), hours: 2 });

    const res = await bookPlan(USER_A, [part('LON-01', 10), part('LON-01', 14)]);

    expect(res.status).toBe(201);
  });

  it('refuses chargers of different cities without touching the database', async () => {
    const res = await bookPlan(USER_A, [part('LON-01', 10), part('MAN-01', 14)]);

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('INVALID_PLAN');
    expect(await rows()).toHaveLength(0);
  });

  it('only one of two identical plans sent at the same time gets through', async () => {
    const parts = [part('LON-01', 10), part('LON-02', 14)];

    const results = await Promise.all([bookPlan(USER_A, parts), bookPlan(USER_B, parts)]);

    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await rows()).toHaveLength(2);
  });

  it('answers every one of ten simultaneous identical plans with 201 or 409, and keeps one', async () => {
    const parts = [part('LON-01', 10), part('LON-02', 14)];

    const results = await Promise.all(Array.from({ length: 10 }, () => bookPlan(randomUUID(), parts)));

    const statuses = results.map((res) => res.status);
    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(9);
    expect(await rows()).toHaveLength(2);
  });

  it('never answers with a server error when many overlapping reservations arrive at once', async () => {
    const book = (user: string, hour: number) =>
      request(app)
        .post('/api/reservations')
        .set('Authorization', bearer(user))
        .send({ chargerId: ids['LON-01'], start: at(hour), hours: 3 });

    // Twenty overlapping reservations of one charger, started together, at three different times.
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, index) => book(randomUUID(), 10 + (index % 3))),
    );

    const statuses = results.map((res) => res.status);
    expect(statuses.every((status) => status === 201 || status === 409)).toBe(true);
    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(await rows()).toHaveLength(1);
  });

  it('never leaves half a plan when two plans fight over the chargers in opposite order', async () => {
    // A takes LON-01 first and LON-02 second, B the other way round: the classic deadlock.
    const a = [part('LON-01', 10), part('LON-02', 14)];
    const b = [part('LON-02', 10), part('LON-01', 14)];

    for (let round = 0; round < 15; round++) {
      await resetReservations(prisma);
      const results = await Promise.all([bookPlan(USER_A, a), bookPlan(USER_B, b)]);

      // These two plans do not collide with each other at all, so both must succeed.
      expect(
        results.map((res) => res.status),
        `round ${round}`,
      ).toEqual([201, 201]);
      expect(await rows(), `round ${round}`).toHaveLength(4);
    }
  });

  it('never leaves half a plan when two plans that do collide are sent in opposite order', async () => {
    // The parts are saved in time order, so two plans can never wait for each other in a circle.
    const a = [part('LON-01', 10), part('LON-02', 14)];
    const c = [part('LON-02', 9, 2), part('LON-01', 11, 2)];

    for (let round = 0; round < 15; round++) {
      await resetReservations(prisma);
      const results = await Promise.all([bookPlan(USER_A, a), bookPlan(USER_B, c)]);

      const statuses = results.map((res) => res.status).sort();
      // A and C collide on LON-01 (10-12 and 11-13): one gets through, the other is refused.
      expect(statuses, `round ${round}`).toEqual([201, 409]);
      const stored = await rows();
      expect(stored, `round ${round}`).toHaveLength(2);
      expect(new Set(stored.map((row) => row.planId)).size, `round ${round}`).toBe(1);
    }
  });
});

describe('repository on a real database', () => {
  const row = (code: string, startHour: number, endHour: number, userId = USER_A) => ({
    chargerId: ids[code]!,
    userId,
    startsAt: new Date(at(startHour)),
    endsAt: new Date(at(endHour)),
  });

  it('rolls back the parts already saved when a later one breaks a CHECK constraint', async () => {
    const tooLong = row('LON-02', 14, 21);

    await expect(repository.createPlan(randomUUID(), [row('LON-01', 10, 12), tooLong])).rejects.toBeTruthy();

    expect(await rows()).toHaveLength(0);
  });

  it('rolls back when a later part starts at a quarter past', async () => {
    const quarter = {
      chargerId: ids['LON-02']!,
      userId: USER_A,
      startsAt: new Date('2026-12-10T14:15:00Z'),
      endsAt: new Date('2026-12-10T16:15:00Z'),
    };

    await expect(repository.createPlan(randomUUID(), [row('LON-01', 10, 12), quarter])).rejects.toBeTruthy();

    expect(await rows()).toHaveLength(0);
  });

  it('rolls back when two parts of the plan itself collide', async () => {
    await expect(
      repository.createPlan(randomUUID(), [row('LON-01', 10, 12), row('LON-01', 11, 13)]),
    ).rejects.toBeTruthy();

    expect(await rows()).toHaveLength(0);
  });

  it('rolls back when a charger does not exist', async () => {
    const unknown = { ...row('LON-02', 14, 16), chargerId: randomUUID() };

    await expect(repository.createPlan(randomUUID(), [row('LON-01', 10, 12), unknown])).rejects.toBeTruthy();

    expect(await rows()).toHaveLength(0);
  });

  it('returns the saved parts with their chargers', async () => {
    const planId = randomUUID();

    const saved = await repository.createPlan(planId, [row('LON-01', 10, 12), row('LON-02', 14, 16)]);

    expect(saved.map((record) => [record.planId, record.charger.code])).toEqual([
      [planId, 'LON-01'],
      [planId, 'LON-02'],
    ]);
  });

  describe('cancelOwned', () => {
    const before = new Date(at(1));

    it('removes every part of the plan of the owner', async () => {
      const saved = await repository.createPlan(randomUUID(), [row('LON-01', 10, 12), row('LON-02', 14, 16)]);

      expect(await repository.cancelOwned(saved[1]!.id, USER_A, before)).toBe('cancelled');

      expect(await rows()).toHaveLength(0);
    });

    it('removes nothing for somebody else', async () => {
      const saved = await repository.createPlan(randomUUID(), [row('LON-01', 10, 12), row('LON-02', 14, 16)]);

      expect(await repository.cancelOwned(saved[0]!.id, USER_B, before)).toBe('not-found');

      expect(await rows()).toHaveLength(2);
    });

    it('does not touch a part with the same plan id that belongs to another user', async () => {
      const planId = randomUUID();
      const saved = await repository.createPlan(planId, [row('LON-01', 10, 12), row('LON-02', 14, 16)]);
      await prisma.reservation.create({
        data: { ...row('LON-01', 18, 20, USER_B), planId },
      });

      await repository.cancelOwned(saved[0]!.id, USER_A, before);

      const left = await rows();
      expect(left).toHaveLength(1);
      expect(left[0]?.userId).toBe(USER_B);
    });

    it('removes only one reservation that is not part of a plan', async () => {
      const single = await repository.create(row('LON-01', 10, 12));
      await repository.create(row('LON-02', 14, 16));

      expect(await repository.cancelOwned(single.id, USER_A, before)).toBe('cancelled');

      expect(await rows()).toHaveLength(1);
    });

    it('says not-found for an id that does not exist', async () => {
      expect(await repository.cancelOwned(randomUUID(), USER_A, before)).toBe('not-found');
    });

    it('removes only the parts that have not begun, and the part that was asked for if it has not', async () => {
      const saved = await repository.createPlan(randomUUID(), [row('LON-01', 10, 12), row('LON-02', 14, 16)]);

      expect(await repository.cancelOwned(saved[1]!.id, USER_A, new Date(at(11)))).toBe('cancelled');

      expect((await rows()).map((kept) => kept.id)).toEqual([saved[0]!.id]);
    });

    it('keeps the whole plan when the part that was asked for has begun', async () => {
      const saved = await repository.createPlan(randomUUID(), [row('LON-01', 10, 12), row('LON-02', 14, 16)]);

      expect(await repository.cancelOwned(saved[0]!.id, USER_A, new Date(at(11)))).toBe('started');

      expect(await rows()).toHaveLength(2);
    });
  });
});
