import type { Express } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChargersRepository } from '../../src/modules/chargers/chargers.repository.js';
import type { ChargerDto } from '../../src/modules/chargers/chargers.types.js';
import { logger } from '../../src/shared/logger.js';
import { bearer, buildApp, type BuildAppOptions } from '../helpers/app.js';
import {
  CHARGER_1,
  CHARGER_2,
  InMemoryReservations,
  MEMORY_CHARGERS,
  UNKNOWN_CHARGER,
  USER_A,
  USER_B,
} from '../helpers/memoryReservations.js';

// "Now" in the default test app is 2026-12-03T10:00Z.
const FIRST = '2026-12-10T10:00:00Z';
const SECOND = '2026-12-10T14:00:00Z';

const charger = (id: string, code: string, city: string): ChargerDto => ({
  id,
  code,
  name: code,
  location: `${city}, somewhere`,
  city,
});
const TWO_CITIES: ChargersRepository = {
  findAll: async () => [charger(CHARGER_1, 'LON-01', 'London'), charger(CHARGER_2, 'MAN-01', 'Manchester')],
};

function setup(options: BuildAppOptions = {}) {
  const repository = new InMemoryReservations();
  const app = buildApp(undefined, undefined, {
    chargers: MEMORY_CHARGERS,
    ...options,
    reservations: repository,
  });
  return { app, repository };
}

const part = (chargerId = CHARGER_1, start = FIRST, hours = 2) => ({ chargerId, start, hours });
const twoParts = () => ({ parts: [part(CHARGER_1, FIRST), part(CHARGER_2, SECOND)] });

const bookPlan = (app: Express, user: string | undefined, body: unknown) => {
  const req = request(app).post('/api/reservation-plans');
  if (user) req.set('Authorization', bearer(user));
  return req.send(body as object);
};
const mine = (app: Express, user = USER_A) =>
  request(app).get('/api/reservations').set('Authorization', bearer(user));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('POST /api/reservation-plans', () => {
  it('reserves all the parts and answers 201 with the plan', async () => {
    const { app } = setup();

    const res = await bookPlan(app, USER_A, twoParts());

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.body.planId).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.body.hours).toBe(4);
    expect(res.body.reservations).toHaveLength(2);
    expect(res.body.reservations[0]).toMatchObject({
      chargerId: CHARGER_1,
      charger: { code: 'LON-01' },
      start: '2026-12-10T10:00:00.000Z',
      end: '2026-12-10T12:00:00.000Z',
      hours: 2,
      planId: res.body.planId,
    });
    expect(res.body.reservations[1]).toMatchObject({
      chargerId: CHARGER_2,
      start: '2026-12-10T14:00:00.000Z',
      planId: res.body.planId,
    });
  });

  it('gives all the parts the same plan id, and the list shows it', async () => {
    const { app } = setup();
    const { body } = await bookPlan(app, USER_A, twoParts());

    const list = await mine(app);

    expect(list.body.reservations).toHaveLength(2);
    expect(list.body.reservations.map((r: { planId: string }) => r.planId)).toEqual([
      body.planId,
      body.planId,
    ]);
  });

  it('gives different plans different ids', async () => {
    const { app } = setup();
    const first = await bookPlan(app, USER_A, twoParts());
    const second = await bookPlan(app, USER_A, {
      parts: [part(CHARGER_1, '2026-12-11T10:00:00Z'), part(CHARGER_2, '2026-12-11T14:00:00Z')],
    });

    expect(second.status).toBe(201);
    expect(second.body.planId).not.toBe(first.body.planId);
  });

  it('puts the parts in time order whatever the order in the request', async () => {
    const { app } = setup();

    const res = await bookPlan(app, USER_A, { parts: [part(CHARGER_2, SECOND), part(CHARGER_1, FIRST)] });

    expect(res.status).toBe(201);
    expect(res.body.reservations.map((r: { start: string }) => r.start)).toEqual([
      '2026-12-10T10:00:00.000Z',
      '2026-12-10T14:00:00.000Z',
    ]);
  });

  it('accepts three parts and parts that follow each other directly', async () => {
    const { app } = setup();

    const res = await bookPlan(app, USER_A, {
      parts: [
        part(CHARGER_1, '2026-12-10T10:00:00Z', 1),
        part(CHARGER_2, '2026-12-10T11:00:00Z', 2),
        part(CHARGER_2, '2026-12-10T15:00:00Z', 3),
      ],
    });

    expect(res.status).toBe(201);
    expect(res.body.hours).toBe(6);
    expect(res.body.reservations).toHaveLength(3);
  });

  it('allows several parts on the same charger', async () => {
    const res = await bookPlan(setup().app, USER_A, {
      parts: [part(CHARGER_1, FIRST), part(CHARGER_1, SECOND)],
    });

    expect(res.status).toBe(201);
  });

  it('never returns the user id', async () => {
    const res = await bookPlan(setup().app, USER_A, twoParts());

    expect(JSON.stringify(res.body)).not.toContain(USER_A);
  });

  it('shows the parts to other users as taken times, without an id', async () => {
    const { app } = setup();
    await bookPlan(app, USER_A, twoParts());

    const calendar = await request(app)
      .get('/api/reservations/calendar?from=2026-12-10T00:00:00Z&to=2026-12-11T00:00:00Z')
      .set('Authorization', bearer(USER_B));

    expect(calendar.body.reservations).toHaveLength(2);
    expect(calendar.body.reservations.every((entry: { mine: boolean }) => entry.mine === false)).toBe(true);
    expect(JSON.stringify(calendar.body)).not.toContain('planId');
  });

  describe('validation', () => {
    it.each([
      ['no parts', {}],
      ['one part', { parts: [part()] }],
      ['four parts', { parts: [part(), part(), part(), part()] }],
      ['parts that are not a list', { parts: 'x' }],
      ['a part that starts at a quarter past', { parts: [part(), part(CHARGER_2, '2026-12-10T14:15:00Z')] }],
      ['a part that lasts 0 hours', { parts: [part(), part(CHARGER_2, SECOND, 0)] }],
      ['a part that lasts 7 hours', { parts: [part(), part(CHARGER_2, SECOND, 7)] }],
      ['a part without a charger', { parts: [part(), { start: SECOND, hours: 2 }] }],
    ])('answers 400 for %s', async (_name, body) => {
      const { app, repository } = setup();

      const res = await bookPlan(app, USER_A, body);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(repository.rows).toHaveLength(0);
    });

    it('answers 401 without a session', async () => {
      const { app } = setup();

      expect((await bookPlan(app, undefined, twoParts())).status).toBe(401);
    });

    it('answers 400 for a body that is not JSON', async () => {
      const res = await request(setup().app)
        .post('/api/reservation-plans')
        .set('Authorization', bearer(USER_A))
        .set('Content-Type', 'application/json')
        .send('{ nope');

      expect(res.status).toBe(400);
    });
  });

  describe('rules of a plan', () => {
    it('answers 422 INVALID_PLAN when two parts overlap, even on different chargers', async () => {
      const { app, repository } = setup();

      const res = await bookPlan(app, USER_A, {
        parts: [part(CHARGER_1, '2026-12-10T10:00:00Z', 3), part(CHARGER_2, '2026-12-10T12:00:00Z', 2)],
      });

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('INVALID_PLAN');
      expect(repository.rows).toHaveLength(0);
    });

    it('answers 422 INVALID_PLAN when the parts add up to more than 6 hours', async () => {
      const { app, repository } = setup();

      const res = await bookPlan(app, USER_A, {
        parts: [part(CHARGER_1, FIRST, 4), part(CHARGER_2, '2026-12-10T16:00:00Z', 3)],
      });

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('INVALID_PLAN');
      expect(repository.rows).toHaveLength(0);
    });

    it('answers 422 INVALID_PLAN when the chargers are in different cities', async () => {
      const { app, repository } = setup({ chargers: TWO_CITIES });

      const res = await bookPlan(app, USER_A, twoParts());

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('INVALID_PLAN');
      expect(repository.rows).toHaveLength(0);
    });

    it('allows two chargers of one city', async () => {
      const res = await bookPlan(setup({ chargers: TWO_CITIES }).app, USER_A, {
        parts: [part(CHARGER_1, FIRST), part(CHARGER_1, SECOND)],
      });

      expect(res.status).toBe(201);
    });

    it('answers 422 UNKNOWN_CHARGER for a charger that does not exist', async () => {
      const { app, repository } = setup();

      const res = await bookPlan(app, USER_A, {
        parts: [part(CHARGER_1, FIRST), part(UNKNOWN_CHARGER, SECOND)],
      });

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('UNKNOWN_CHARGER');
      expect(repository.rows).toHaveLength(0);
    });

    it('answers 422 IN_PAST when any part starts in the past, and saves nothing', async () => {
      const { app, repository } = setup();

      const res = await bookPlan(app, USER_A, {
        parts: [part(CHARGER_1, '2026-12-03T09:00:00Z'), part(CHARGER_2, SECOND)],
      });

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('IN_PAST');
      expect(repository.rows).toHaveLength(0);
    });

    it('answers 422 TOO_FAR when a later part starts more than 31 days ahead, and saves nothing', async () => {
      const { app, repository } = setup();

      const res = await bookPlan(app, USER_A, {
        parts: [part(CHARGER_1, FIRST), part(CHARGER_2, '2027-02-01T10:00:00Z')],
      });

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('TOO_FAR');
      expect(res.body.details.latestStart).toBe('2027-01-03T10:00:00.000Z');
      expect(repository.rows).toHaveLength(0);
    });

    it('allows a part that starts exactly 31 days ahead', async () => {
      const res = await bookPlan(setup().app, USER_A, {
        parts: [part(CHARGER_1, FIRST), part(CHARGER_2, '2027-01-03T10:00:00Z')],
      });

      expect(res.status).toBe(201);
    });
  });

  describe('all or nothing', () => {
    it('answers 409 and saves none of the parts when one is taken', async () => {
      const { app, repository } = setup();
      await request(app)
        .post('/api/reservations')
        .set('Authorization', bearer(USER_B))
        .send(part(CHARGER_2, '2026-12-10T13:00:00Z', 2));

      const res = await bookPlan(app, USER_A, twoParts());

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SLOT_TAKEN');
      expect(res.body.details.parts).toEqual([1]);
      expect(repository.rows).toHaveLength(1);
      expect((await mine(app)).body.reservations).toEqual([]);
    });

    it('names every part that is taken, by its place in the request', async () => {
      const { app } = setup();
      await request(app)
        .post('/api/reservations')
        .set('Authorization', bearer(USER_B))
        .send(part(CHARGER_1, FIRST));
      await request(app)
        .post('/api/reservations')
        .set('Authorization', bearer(USER_B))
        .send(part(CHARGER_2, SECOND));

      const res = await bookPlan(app, USER_A, { parts: [part(CHARGER_2, SECOND), part(CHARGER_1, FIRST)] });

      expect(res.status).toBe(409);
      expect(res.body.details.parts).toEqual([0, 1]);
    });

    it('answers 409 when the plan collides with a reservation of its own user', async () => {
      const { app } = setup();
      await request(app)
        .post('/api/reservations')
        .set('Authorization', bearer(USER_A))
        .send(part(CHARGER_1, FIRST));

      const res = await bookPlan(app, USER_A, twoParts());

      expect(res.status).toBe(409);
      expect(res.body.details.parts).toEqual([0]);
    });

    it('still answers 409 when the taken parts cannot be looked up', async () => {
      vi.spyOn(logger, 'error').mockImplementation(() => undefined);
      const { app, repository } = setup();
      await request(app)
        .post('/api/reservations')
        .set('Authorization', bearer(USER_B))
        .send(part(CHARGER_2, SECOND));
      vi.spyOn(repository, 'findByCharger').mockRejectedValue(new Error('database down'));

      const res = await bookPlan(app, USER_A, twoParts());

      expect(res.status).toBe(409);
      expect(res.body.details.parts).toEqual([]);
    });

    it('lets the same plan through once the conflict is gone', async () => {
      const { app } = setup();
      const other = await request(app)
        .post('/api/reservations')
        .set('Authorization', bearer(USER_B))
        .send(part(CHARGER_2, SECOND));
      expect((await bookPlan(app, USER_A, twoParts())).status).toBe(409);

      await request(app).delete(`/api/reservations/${other.body.id}`).set('Authorization', bearer(USER_B));

      expect((await bookPlan(app, USER_A, twoParts())).status).toBe(201);
    });

    it('passes on an unexpected database error as a 500, without saving anything', async () => {
      vi.spyOn(logger, 'error').mockImplementation(() => undefined);
      const { app, repository } = setup();
      vi.spyOn(repository, 'createPlan').mockRejectedValue(new Error('boom'));

      const res = await bookPlan(app, USER_A, twoParts());

      expect(res.status).toBe(500);
      expect(res.body.code).toBe('INTERNAL_ERROR');
      expect(repository.rows).toHaveLength(0);
    });
  });

  it('shares the creation limit with single reservations', async () => {
    const { app } = setup({ reservationRateLimit: 1 });
    await request(app).post('/api/reservations').set('Authorization', bearer(USER_A)).send(part());

    const res = await bookPlan(app, USER_A, twoParts());

    expect(res.status).toBe(429);
    expect(res.body.code).toBe('RATE_LIMITED');
  });
});

describe('DELETE /api/reservations/:id for a plan', () => {
  const planOf = async (app: Express, user = USER_A) =>
    (await bookPlan(app, user, twoParts())).body as { planId: string; reservations: { id: string }[] };

  it('cancels every part of the plan when one part is cancelled', async () => {
    const { app, repository } = setup();
    const plan = await planOf(app);

    const res = await request(app)
      .delete(`/api/reservations/${plan.reservations[0]!.id}`)
      .set('Authorization', bearer(USER_A));

    expect(res.status).toBe(204);
    expect(repository.rows).toHaveLength(0);
  });

  it('does the same from any part, including the last one', async () => {
    const { app, repository } = setup();
    const plan = await planOf(app);

    await request(app)
      .delete(`/api/reservations/${plan.reservations[1]!.id}`)
      .set('Authorization', bearer(USER_A));

    expect(repository.rows).toHaveLength(0);
  });

  it('frees the times so that they can be booked again', async () => {
    const { app } = setup();
    const plan = await planOf(app);
    await request(app)
      .delete(`/api/reservations/${plan.reservations[0]!.id}`)
      .set('Authorization', bearer(USER_A));

    const again = await request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(USER_B))
      .send(part(CHARGER_2, SECOND));

    expect(again.status).toBe(201);
  });

  it('answers 404 to somebody else and leaves the plan alone', async () => {
    const { app, repository } = setup();
    const plan = await planOf(app);

    const res = await request(app)
      .delete(`/api/reservations/${plan.reservations[0]!.id}`)
      .set('Authorization', bearer(USER_B));

    expect(res.status).toBe(404);
    expect(repository.rows).toHaveLength(2);
  });

  it('leaves the other reservations of the user and other plans alone', async () => {
    const { app, repository } = setup();
    const plan = await planOf(app);
    const single = await request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(USER_A))
      .send(part(CHARGER_1, '2026-12-12T10:00:00Z'));
    const otherPlan = (
      await bookPlan(app, USER_A, {
        parts: [part(CHARGER_1, '2026-12-13T10:00:00Z'), part(CHARGER_2, '2026-12-13T14:00:00Z')],
      })
    ).body as { planId: string };

    await request(app)
      .delete(`/api/reservations/${plan.reservations[0]!.id}`)
      .set('Authorization', bearer(USER_A));

    expect(repository.rows.map((row) => row.planId).sort()).toEqual(
      [null, otherPlan.planId, otherPlan.planId].sort(),
    );
    expect(repository.rows.some((row) => row.id === single.body.id)).toBe(true);
  });

  it('keeps cancelling a single reservation as before', async () => {
    const { app, repository } = setup();
    const a = await request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(USER_A))
      .send(part(CHARGER_1, FIRST));
    await request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(USER_A))
      .send(part(CHARGER_2, SECOND));

    const res = await request(app)
      .delete(`/api/reservations/${a.body.id}`)
      .set('Authorization', bearer(USER_A));

    expect(res.status).toBe(204);
    expect(repository.rows).toHaveLength(1);
  });

  it('answers 404 the second time', async () => {
    const { app } = setup();
    const plan = await planOf(app);
    await request(app)
      .delete(`/api/reservations/${plan.reservations[0]!.id}`)
      .set('Authorization', bearer(USER_A));

    const again = await request(app)
      .delete(`/api/reservations/${plan.reservations[1]!.id}`)
      .set('Authorization', bearer(USER_A));

    expect(again.status).toBe(404);
  });
});
