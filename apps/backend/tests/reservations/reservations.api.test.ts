import type { Express } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_ACTIVE_RESERVATIONS } from '../../src/modules/reservations/reservations.constants.js';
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
const START = '2026-12-10T10:00:00Z';

function setup(options: BuildAppOptions = {}) {
  const repository = new InMemoryReservations();
  const app = buildApp(undefined, undefined, { ...options, reservations: repository });
  return { app, repository };
}

const book = (app: Express, user: string | undefined, body: unknown) => {
  const req = request(app).post('/api/reservations');
  if (user) req.set('Authorization', bearer(user));
  return req.send(body as object);
};

const slot = (chargerId = CHARGER_1, start = START, hours = 2) => ({ chargerId, start, hours });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('POST /api/reservations', () => {
  it('creates a reservation and answers 201 with it', async () => {
    const { app } = setup();

    const res = await book(app, USER_A, slot());

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      chargerId: CHARGER_1,
      charger: { code: 'LON-01', name: 'Charger 1', location: 'London' },
      start: '2026-12-10T10:00:00.000Z',
      end: '2026-12-10T12:00:00.000Z',
      hours: 2,
      planId: null,
    });
    expect(res.body.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('never returns the user id', async () => {
    const res = await book(setup().app, USER_A, slot());

    expect(JSON.stringify(res.body)).not.toContain(USER_A);
  });

  it('tells shared caches not to keep it', async () => {
    const res = await book(setup().app, USER_A, slot());

    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it('answers 409 SLOT_TAKEN when the charger is busy', async () => {
    const { app } = setup();
    await book(app, USER_A, slot());

    const res = await book(app, USER_B, slot(CHARGER_1, '2026-12-10T11:00:00Z', 2));

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SLOT_TAKEN');
  });

  it('answers 409 even when the same user books the same slot twice', async () => {
    const { app } = setup();
    await book(app, USER_A, slot());

    expect((await book(app, USER_A, slot())).status).toBe(409);
  });

  it('allows a slot right after another one and the same time on another charger', async () => {
    const { app } = setup();
    await book(app, USER_A, slot());

    expect((await book(app, USER_B, slot(CHARGER_1, '2026-12-10T12:00:00Z', 1))).status).toBe(201);
    expect((await book(app, USER_B, slot(CHARGER_2))).status).toBe(201);
  });

  it('answers 422 IN_PAST for a start in the past', async () => {
    const res = await book(setup().app, USER_A, slot(CHARGER_1, '2026-12-01T10:00:00Z'));

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('IN_PAST');
  });

  it('answers 422 TOO_FAR for a start more than 31 days ahead', async () => {
    const res = await book(setup().app, USER_A, slot(CHARGER_1, '2027-01-03T11:00:00Z'));

    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({
      code: 'TOO_FAR',
      details: { latestStart: '2027-01-03T10:00:00.000Z' },
    });
  });

  it('accepts a start exactly 31 days ahead', async () => {
    const res = await book(setup().app, USER_A, slot(CHARGER_1, '2027-01-03T10:00:00Z'));

    expect(res.status).toBe(201);
  });

  describe('half-hour starts', () => {
    it('creates a reservation that starts on the half hour', async () => {
      const res = await book(setup().app, USER_A, slot(CHARGER_1, '2026-12-10T10:30:00Z', 2));

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        start: '2026-12-10T10:30:00.000Z',
        end: '2026-12-10T12:30:00.000Z',
        hours: 2,
      });
    });

    it('detects an overlap of half an hour', async () => {
      const { app } = setup();
      await book(app, USER_A, slot(CHARGER_1, '2026-12-10T10:00:00Z', 2));

      const res = await book(app, USER_B, slot(CHARGER_1, '2026-12-10T11:30:00Z', 1));

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SLOT_TAKEN');
    });

    it('lets a reservation start exactly when another one ends, on the half hour', async () => {
      const { app } = setup();
      await book(app, USER_A, slot(CHARGER_1, '2026-12-10T10:30:00Z', 1));

      expect((await book(app, USER_B, slot(CHARGER_1, '2026-12-10T11:30:00Z', 1))).status).toBe(201);
    });

    it('allows the 30-minute gap that remains between two reservations', async () => {
      const { app } = setup();
      await book(app, USER_A, slot(CHARGER_1, '2026-12-10T10:00:00Z', 2));

      expect((await book(app, USER_B, slot(CHARGER_1, '2026-12-10T12:30:00Z', 1))).status).toBe(201);
    });

    it('still rejects a start at a quarter past', async () => {
      const res = await book(setup().app, USER_A, slot(CHARGER_1, '2026-12-10T10:45:00Z'));

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });
  });

  it('answers 422 UNKNOWN_CHARGER for a charger that does not exist', async () => {
    const res = await book(setup().app, USER_A, slot(UNKNOWN_CHARGER));

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('UNKNOWN_CHARGER');
  });

  describe('validation (400)', () => {
    const rejected = async (user: string | undefined, body: unknown) => {
      const { app, repository } = setup();
      const res = await book(app, user, body);
      expect(repository.rows).toHaveLength(0);
      return res;
    };

    it.each([
      ['0 hours', { hours: 0 }],
      ['7 hours', { hours: 7 }],
      ['negative hours', { hours: -2 }],
      ['fractional hours', { hours: 1.5 }],
      ['hours as text', { hours: '2' }],
      ['a start at a quarter past', { start: '2026-12-10T10:15:00Z' }],
      ['a start with seconds', { start: '2026-12-10T10:00:30Z' }],
      ['a start without a zone', { start: '2026-12-10T10:00:00' }],
      ['a start that is not a date', { start: 'jutro' }],
      ['a charger id that is not a UUID', { chargerId: '42' }],
    ])('rejects %s', async (_name, change) => {
      const res = await rejected(USER_A, { ...slot(), ...change });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(res.body.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ path: expect.any(String) })]),
      );
    });

    it('rejects an empty body', async () => {
      expect((await rejected(USER_A, {})).status).toBe(400);
    });

    it('refuses a request without a session with 401 MISSING_SESSION', async () => {
      const res = await rejected(undefined, slot());

      expect(res.status).toBe(401);
      expect(res.body.code).toBe('MISSING_SESSION');
    });

    it('ignores an X-User-Id header: the id of the owner cannot be chosen by the client', async () => {
      const res = await request(setup().app).post('/api/reservations').set('X-User-Id', USER_A).send(slot());

      expect(res.status).toBe(401);
    });

    it('refuses a token that was not made by the server', async () => {
      const res = await request(setup().app)
        .post('/api/reservations')
        .set('Authorization', 'Bearer eyJ1IjoiYWRtaW4ifQ.forged')
        .send(slot());

      expect(res.status).toBe(401);
      expect(res.body.code).toBe('INVALID_SESSION');
    });

    it('rejects malformed JSON', async () => {
      const { app } = setup();

      const res = await request(app)
        .post('/api/reservations')
        .set('Authorization', bearer(USER_A))
        .set('Content-Type', 'application/json')
        .send('{"chargerId": ');

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });
  });

  it('answers 500 without details when the repository fails unexpectedly', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const { app, repository } = setup();
    vi.spyOn(repository, 'create').mockRejectedValue(new Error('connection refused'));

    const res = await book(app, USER_A, slot());

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ code: 'INTERNAL_ERROR', message: 'Unexpected server error' });
  });

  it('has its own stricter rate limit', async () => {
    const { app } = setup({ reservationRateLimit: 2 });

    const statuses = [];
    for (const hour of [10, 12, 14]) {
      statuses.push((await book(app, USER_A, slot(CHARGER_1, `2026-12-10T${hour}:00:00Z`, 1))).status);
    }
    const listing = await request(app).get('/api/reservations').set('Authorization', bearer(USER_A));

    expect(statuses).toEqual([201, 201, 429]);
    expect(listing.status).toBe(200);
  });
});

describe('GET /api/reservations', () => {
  it('lists only the caller’s reservations, earliest first', async () => {
    const { app } = setup();
    await book(app, USER_A, slot(CHARGER_1, '2026-12-12T10:00:00Z', 1));
    await book(app, USER_B, slot(CHARGER_2, '2026-12-11T10:00:00Z', 1));
    await book(app, USER_A, slot(CHARGER_2, '2026-12-10T10:00:00Z', 2));

    const res = await request(app).get('/api/reservations').set('Authorization', bearer(USER_A));

    expect(res.status).toBe(200);
    expect(res.body.reservations.map((item: { start: string }) => item.start)).toEqual([
      '2026-12-10T10:00:00.000Z',
      '2026-12-12T10:00:00.000Z',
    ]);
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it('returns an empty list for a new user', async () => {
    const res = await request(setup().app).get('/api/reservations').set('Authorization', bearer(USER_A));

    expect(res.body).toEqual({ reservations: [], total: 0, limit: 50, offset: 0 });
  });

  it('answers with one page and the total', async () => {
    const { app } = setup();
    for (const day of [10, 11, 12]) {
      await book(app, USER_A, slot(CHARGER_1, `2026-12-${day}T10:00:00Z`, 1));
    }

    const res = await request(app)
      .get('/api/reservations?limit=2&offset=1')
      .set('Authorization', bearer(USER_A));

    expect(res.status).toBe(200);
    expect(res.body.reservations.map((item: { start: string }) => item.start)).toEqual([
      '2026-12-11T10:00:00.000Z',
      '2026-12-12T10:00:00.000Z',
    ]);
    expect(res.body).toMatchObject({ total: 3, limit: 2, offset: 1 });
  });

  it.each(['limit=0', 'limit=101', 'limit=abc', 'offset=-1', 'offset=1.5'])(
    'refuses the page parameters %s with 400',
    async (query) => {
      const res = await request(setup().app)
        .get(`/api/reservations?${query}`)
        .set('Authorization', bearer(USER_A));

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    },
  );

  it('numbers the parts of a plan in the list', async () => {
    const { app } = setup({ chargers: MEMORY_CHARGERS });
    await request(app)
      .post('/api/reservation-plans')
      .set('Authorization', bearer(USER_A))
      .send({
        parts: [slot(CHARGER_1, '2026-12-10T10:00:00Z', 1), slot(CHARGER_1, '2026-12-10T14:00:00Z', 1)],
      });

    const res = await request(app).get('/api/reservations').set('Authorization', bearer(USER_A));

    expect(res.body.reservations.map((item: { plan: unknown }) => item.plan)).toEqual([
      { part: 1, total: 2 },
      { part: 2, total: 2 },
    ]);
  });

  it('requires a session', async () => {
    const res = await request(setup().app).get('/api/reservations');

    expect(res.status).toBe(401);
  });
});

describe('GET /api/reservations/calendar', () => {
  const range = '?from=2026-12-10T00:00:00Z&to=2026-12-11T00:00:00Z';

  it('shows everyone’s slots, with mine marked and others anonymous', async () => {
    const { app } = setup();
    const own = await book(app, USER_A, slot(CHARGER_1, '2026-12-10T10:00:00Z', 2));
    await book(app, USER_B, slot(CHARGER_2, '2026-12-10T12:00:00Z', 1));

    const res = await request(app)
      .get(`/api/reservations/calendar${range}`)
      .set('Authorization', bearer(USER_A));

    expect(res.status).toBe(200);
    expect(res.body.reservations).toEqual([
      {
        id: own.body.id,
        chargerId: CHARGER_1,
        start: '2026-12-10T10:00:00.000Z',
        end: '2026-12-10T12:00:00.000Z',
        mine: true,
      },
      {
        chargerId: CHARGER_2,
        start: '2026-12-10T12:00:00.000Z',
        end: '2026-12-10T13:00:00.000Z',
        mine: false,
      },
    ]);
    expect(JSON.stringify(res.body)).not.toContain(USER_B);
  });

  it('turns the marks around for the other user', async () => {
    const { app } = setup();
    await book(app, USER_A, slot());

    const res = await request(app)
      .get(`/api/reservations/calendar${range}`)
      .set('Authorization', bearer(USER_B));

    expect(res.body.reservations).toHaveLength(1);
    expect(res.body.reservations[0].mine).toBe(false);
    expect(res.body.reservations[0]).not.toHaveProperty('id');
  });

  it('returns only reservations that overlap the range', async () => {
    const { app } = setup();
    await book(app, USER_A, slot(CHARGER_1, '2026-12-09T10:00:00Z', 2));
    await book(app, USER_A, slot(CHARGER_1, '2026-12-10T10:00:00Z', 2));
    await book(app, USER_A, slot(CHARGER_1, '2026-12-11T10:00:00Z', 2));

    const res = await request(app)
      .get(`/api/reservations/calendar${range}`)
      .set('Authorization', bearer(USER_A));

    expect(res.body.reservations).toHaveLength(1);
  });

  it.each([
    ['no range', ''],
    ['a missing end', '?from=2026-12-10T00:00:00Z'],
    ['an end before the start', '?from=2026-12-11T00:00:00Z&to=2026-12-10T00:00:00Z'],
    ['a range over 62 days', '?from=2026-01-01T00:00:00Z&to=2026-12-31T00:00:00Z'],
    ['dates that are not dates', '?from=dzis&to=jutro'],
  ])('answers 400 for %s', async (_name, query) => {
    const res = await request(setup().app)
      .get(`/api/reservations/calendar${query}`)
      .set('Authorization', bearer(USER_A));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('requires a session', async () => {
    const res = await request(setup().app).get(`/api/reservations/calendar${range}`);

    expect(res.status).toBe(401);
  });
});

describe('DELETE /api/reservations/:id', () => {
  const cancel = (app: Express, user: string | undefined, id: string) => {
    const req = request(app).delete(`/api/reservations/${id}`);
    if (user) req.set('Authorization', bearer(user));
    return req;
  };

  it('cancels the caller’s reservation with 204 and frees the slot', async () => {
    const { app, repository } = setup();
    const created = await book(app, USER_A, slot());

    const res = await cancel(app, USER_A, created.body.id);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(repository.rows).toHaveLength(0);
    expect((await book(app, USER_B, slot())).status).toBe(201);
  });

  it('answers 404 for somebody else’s reservation and keeps it', async () => {
    const { app, repository } = setup();
    const created = await book(app, USER_A, slot());

    const res = await cancel(app, USER_B, created.body.id);

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
    expect(repository.rows).toHaveLength(1);
  });

  it('gives the same answer for somebody else’s and a missing reservation', async () => {
    const { app } = setup();
    const created = await book(app, USER_A, slot());

    const foreign = await cancel(app, USER_B, created.body.id);
    const missing = await cancel(app, USER_B, '99999999-9999-4999-8999-999999999999');

    expect(foreign.status).toBe(missing.status);
    expect(foreign.body).toEqual(missing.body);
  });

  it('answers 404 the second time', async () => {
    const { app } = setup();
    const created = await book(app, USER_A, slot());
    await cancel(app, USER_A, created.body.id);

    expect((await cancel(app, USER_A, created.body.id)).status).toBe(404);
  });

  it('answers 400 for an id that is not a UUID', async () => {
    const res = await cancel(setup().app, USER_A, 'abc');

    expect(res.status).toBe(400);
  });

  it('requires a session', async () => {
    const { app } = setup();
    const created = await book(app, USER_A, slot());

    expect((await cancel(app, undefined, created.body.id)).status).toBe(401);
  });
});

describe('CORS for the reservation calls', () => {
  it('allows the Authorization header and DELETE in the preflight', async () => {
    const res = await request(setup().app)
      .options('/api/reservations/99999999-9999-4999-8999-999999999999')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'DELETE')
      .set('Access-Control-Request-Headers', 'authorization,content-type');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-methods']).toContain('DELETE');
    expect(res.headers['access-control-allow-headers']).toMatch(/authorization/i);
  });

  it('does not allow another origin', async () => {
    const res = await request(setup().app)
      .get('/api/reservations')
      .set('Origin', 'https://evil.example')
      .set('Authorization', bearer(USER_A));

    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });
});

describe('DELETE /api/reservations/:id for reservations that have begun', () => {
  // "Now" is 2026-12-03T10:00Z.
  const row = (startHour: number, endHour: number, day = 3) => ({
    chargerId: CHARGER_1,
    userId: USER_A,
    startsAt: new Date(Date.UTC(2026, 11, day, startHour)),
    endsAt: new Date(Date.UTC(2026, 11, day, endHour)),
  });
  const cancel = (app: Express, id: string) =>
    request(app).delete(`/api/reservations/${id}`).set('Authorization', bearer(USER_A));

  it('refuses a reservation in progress with 422 ALREADY_STARTED and keeps it', async () => {
    const { app, repository } = setup();
    const inProgress = await repository.create(row(9, 11));

    const res = await cancel(app, inProgress.id);

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('ALREADY_STARTED');
    expect(repository.rows).toHaveLength(1);
  });

  it('refuses a reservation that is over', async () => {
    const { app, repository } = setup();
    const over = await repository.create(row(6, 8));

    expect((await cancel(app, over.id)).status).toBe(422);
    expect(repository.rows).toHaveLength(1);
  });

  it('refuses a reservation that starts exactly now', async () => {
    const { app, repository } = setup();
    const starting = await repository.create(row(10, 12));

    expect((await cancel(app, starting.id)).status).toBe(422);
  });

  it('cancelling an upcoming part of a plan keeps the part that has begun', async () => {
    const { app, repository } = setup();
    const planId = 'aaaaaaaa-0000-4000-8000-000000000001';
    const [begun, upcoming] = await repository.createPlan(planId, [row(9, 11), row(14, 16)]);

    const res = await cancel(app, upcoming!.id);

    expect(res.status).toBe(204);
    expect(repository.rows.map((kept) => kept.id)).toEqual([begun!.id]);
  });

  it('refuses the part that has begun even though the plan has upcoming parts', async () => {
    const { app, repository } = setup();
    const [begun] = await repository.createPlan('aaaaaaaa-0000-4000-8000-000000000002', [
      row(9, 11),
      row(14, 16),
    ]);

    expect((await cancel(app, begun!.id)).status).toBe(422);
    expect(repository.rows).toHaveLength(2);
  });
});

describe('the limit of reservations that have not ended', () => {
  // One hour each, on the hour, a day apart: none of them overlaps another.
  const fill = async (app: Express, user: string, count: number) => {
    for (let day = 0; day < count; day += 1) {
      const start = new Date(Date.UTC(2026, 11, 5 + day, 10)).toISOString();
      expect((await book(app, user, slot(CHARGER_1, start, 1))).status).toBe(201);
    }
  };
  const eleventh = slot(CHARGER_1, '2026-12-20T10:00:00Z', 1);

  it('refuses the reservation over the limit with 422 TOO_MANY_RESERVATIONS', async () => {
    const { app, repository } = setup();
    await fill(app, USER_A, MAX_ACTIVE_RESERVATIONS);

    const res = await book(app, USER_A, eleventh);

    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({
      code: 'TOO_MANY_RESERVATIONS',
      details: { max: MAX_ACTIVE_RESERVATIONS },
    });
    expect(repository.rows).toHaveLength(MAX_ACTIVE_RESERVATIONS);
  });

  it('counts per user, so another user can still book', async () => {
    const { app } = setup();
    await fill(app, USER_A, MAX_ACTIVE_RESERVATIONS);

    expect((await book(app, USER_B, eleventh)).status).toBe(201);
  });

  it('frees a place when a reservation is cancelled', async () => {
    const { app, repository } = setup();
    await fill(app, USER_A, MAX_ACTIVE_RESERVATIONS);

    await request(app)
      .delete(`/api/reservations/${repository.rows[0]!.id}`)
      .set('Authorization', bearer(USER_A));

    expect((await book(app, USER_A, eleventh)).status).toBe(201);
  });

  it('does not count reservations that have ended', async () => {
    const { app, repository } = setup();
    const ended = (day: number) => ({
      chargerId: CHARGER_1,
      userId: USER_A,
      startsAt: new Date(Date.UTC(2026, 11, day, 6)),
      endsAt: new Date(Date.UTC(2026, 11, day, 8)),
    });
    for (let day = 1; day <= MAX_ACTIVE_RESERVATIONS; day += 1) await repository.create(ended(day));

    expect((await book(app, USER_A, slot())).status).toBe(201);
  });

  it('refuses a plan that would go over the limit and saves none of its parts', async () => {
    const { app, repository } = setup({ chargers: MEMORY_CHARGERS });
    await fill(app, USER_A, MAX_ACTIVE_RESERVATIONS - 1);

    const res = await request(app)
      .post('/api/reservation-plans')
      .set('Authorization', bearer(USER_A))
      .send({
        parts: [slot(CHARGER_1, '2026-12-20T10:00:00Z', 1), slot(CHARGER_2, '2026-12-20T12:00:00Z', 1)],
      });

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('TOO_MANY_RESERVATIONS');
    expect(repository.rows).toHaveLength(MAX_ACTIVE_RESERVATIONS - 1);
  });
});
