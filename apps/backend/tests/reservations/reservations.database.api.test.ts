import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/db/client.js';
import { PrismaChargersRepository } from '../../src/modules/chargers/chargers.repository.js';
import { PrismaReservationsRepository } from '../../src/modules/reservations/reservations.repository.js';
import { bearer, buildApp } from '../helpers/app.js';
import { createTestPrisma, prepareChargers, resetReservations } from '../helpers/db.js';
import { USER_A, USER_B } from '../helpers/memoryReservations.js';

// The whole stack on a real Postgres: the constraint, not mocks, decides about conflicts.
let prisma: PrismaClient;
let app: ReturnType<typeof buildApp>;
let chargerId: string;
let otherChargerId: string;

const book = (user: string, id: string, start: string, hours: number) =>
  request(app)
    .post('/api/reservations')
    .set('Authorization', bearer(user))
    .send({ chargerId: id, start, hours });

beforeAll(async () => {
  prisma = createTestPrisma();
  await prepareChargers(prisma);
  app = buildApp(undefined, undefined, {
    chargers: new PrismaChargersRepository(prisma),
    reservations: new PrismaReservationsRepository(prisma),
  });
  const chargers = (await request(app).get('/api/chargers')).body.chargers;
  const idOf = (code: string) => chargers.find((charger: { code: string }) => charger.code === code).id;
  chargerId = idOf('LON-01');
  otherChargerId = idOf('LON-02');
});

beforeEach(async () => {
  await resetReservations(prisma);
});

afterAll(async () => {
  await resetReservations(prisma);
  await prisma.$disconnect();
});

describe('reservations on a real database', () => {
  it('stores a reservation and shows it in the list and the calendar', async () => {
    const created = await book(USER_A, chargerId, '2026-12-10T10:00:00Z', 2);
    const mine = await request(app).get('/api/reservations').set('Authorization', bearer(USER_A));
    const calendar = await request(app)
      .get('/api/reservations/calendar?from=2026-12-10T00:00:00Z&to=2026-12-11T00:00:00Z')
      .set('Authorization', bearer(USER_B));

    expect(created.status).toBe(201);
    expect(mine.body.reservations).toHaveLength(1);
    expect(mine.body.reservations[0].charger.code).toBe('LON-01');
    expect(calendar.body.reservations).toEqual([
      {
        chargerId,
        start: '2026-12-10T10:00:00.000Z',
        end: '2026-12-10T12:00:00.000Z',
        mine: false,
      },
    ]);
  });

  it('answers 409 for every kind of overlap', async () => {
    await book(USER_A, chargerId, '2026-12-10T10:00:00Z', 3);

    for (const [start, hours] of [
      ['2026-12-10T10:00:00Z', 3],
      ['2026-12-10T09:00:00Z', 2],
      ['2026-12-10T12:00:00Z', 2],
      ['2026-12-10T11:00:00Z', 1],
      ['2026-12-10T08:00:00Z', 6],
    ] as const) {
      const res = await book(USER_B, chargerId, start, hours);
      expect(res.status, `${start} for ${hours} h`).toBe(409);
      expect(res.body.code).toBe('SLOT_TAKEN');
    }
    expect(await prisma.reservation.count()).toBe(1);
  });

  it('accepts adjacent slots and the same time on another charger', async () => {
    await book(USER_A, chargerId, '2026-12-10T10:00:00Z', 2);

    expect((await book(USER_B, chargerId, '2026-12-10T12:00:00Z', 2)).status).toBe(201);
    expect((await book(USER_B, chargerId, '2026-12-10T08:00:00Z', 2)).status).toBe(201);
    expect((await book(USER_B, otherChargerId, '2026-12-10T10:00:00Z', 2)).status).toBe(201);
  });

  it('lets exactly one of two simultaneous requests win', async () => {
    const [first, second] = await Promise.all([
      book(USER_A, chargerId, '2026-12-10T10:00:00Z', 2),
      book(USER_B, chargerId, '2026-12-10T10:00:00Z', 2),
    ]);

    expect([first.status, second.status].sort()).toEqual([201, 409]);
    expect(await prisma.reservation.count()).toBe(1);
  });

  it('keeps simultaneous requests for different slots', async () => {
    const results = await Promise.all(
      [10, 12, 14, 16].map((hour) => book(USER_A, chargerId, `2026-12-10T${hour}:00:00Z`, 2)),
    );

    expect(results.map((res) => res.status)).toEqual([201, 201, 201, 201]);
  });

  it('answers 422 UNKNOWN_CHARGER for a charger that does not exist', async () => {
    const res = await book(USER_A, '00000000-0000-4000-8000-000000000000', '2026-12-10T10:00:00Z', 1);

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('UNKNOWN_CHARGER');
  });

  it('refuses to cancel a foreign reservation and keeps it', async () => {
    const created = await book(USER_A, chargerId, '2026-12-10T10:00:00Z', 2);

    const res = await request(app)
      .delete(`/api/reservations/${created.body.id}`)
      .set('Authorization', bearer(USER_B));

    expect(res.status).toBe(404);
    expect(await prisma.reservation.count()).toBe(1);
  });

  it('frees the slot when the owner cancels', async () => {
    const created = await book(USER_A, chargerId, '2026-12-10T10:00:00Z', 2);

    const cancelled = await request(app)
      .delete(`/api/reservations/${created.body.id}`)
      .set('Authorization', bearer(USER_A));
    const again = await book(USER_B, chargerId, '2026-12-10T10:00:00Z', 2);

    expect(cancelled.status).toBe(204);
    expect(again.status).toBe(201);
  });

  it('suggests a free slot and free chargers from the real data on a conflict', async () => {
    await book(USER_A, chargerId, '2026-12-10T10:00:00Z', 2);
    await book(USER_A, otherChargerId, '2026-12-10T11:00:00Z', 1);

    const res = await book(USER_B, chargerId, '2026-12-10T10:00:00Z', 2);

    expect(res.status).toBe(409);
    const suggestions = res.body.details.suggestions as {
      kind: string;
      charger: { code: string };
      start: string;
    }[];
    expect(suggestions[0]).toMatchObject({
      kind: 'NEAREST_FREE_SLOT',
      charger: { code: 'LON-01' },
      start: '2026-12-10T08:00:00.000Z',
    });
    const others = suggestions.filter((item) => item.kind === 'OTHER_CHARGER');
    // LON-02 is busy at 11:00, so the two other London chargers come first, then the first
    // charger of another city.
    expect(others.map((item) => item.charger.code)).toEqual(['LON-03', 'LON-04', 'EDI-01']);
  });

  it('lets the user book a suggested slot', async () => {
    await book(USER_A, chargerId, '2026-12-10T10:00:00Z', 2);
    const conflict = await book(USER_B, chargerId, '2026-12-10T10:00:00Z', 2);

    for (const suggestion of conflict.body.details.suggestions) {
      const res = await book(USER_B, suggestion.chargerId, suggestion.start, 2);
      expect(res.status).toBe(201);
    }
  });
});
