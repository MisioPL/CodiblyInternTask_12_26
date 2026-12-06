import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChargersRepository } from '../../src/modules/chargers/chargers.repository.js';
import type { ChargerDto } from '../../src/modules/chargers/chargers.types.js';
import { ReservationsService } from '../../src/modules/reservations/reservations.service.js';
import type { Suggestion } from '../../src/modules/reservations/reservations.types.js';
import { ConflictError } from '../../src/shared/errors/ConflictError.js';
import { logger } from '../../src/shared/logger.js';
import { bearer, buildApp } from '../helpers/app.js';
import {
  CHARGER_1,
  CHARGER_2,
  InMemoryReservations,
  MEMORY_CHARGERS,
  USER_A,
  USER_B,
} from '../helpers/memoryReservations.js';

const NOW = new Date('2026-12-03T10:00:00Z');
const at = (hour: number, day = 10) => new Date(Date.UTC(2026, 11, day, hour));
const iso = (date: Date) => date.toISOString();

function setup(chargers: ChargersRepository = MEMORY_CHARGERS) {
  const repository = new InMemoryReservations();
  const service = new ReservationsService(repository, chargers, () => NOW);
  const book = (userId: string, chargerId: string, start: Date, hours: number) =>
    service.create(userId, { chargerId, start, hours });
  return { repository, service, book };
}

async function suggestionsFor(promise: Promise<unknown>): Promise<Suggestion[]> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ConflictError);
  expect((error as ConflictError).code).toBe('SLOT_TAKEN');
  return ((error as ConflictError).details as { suggestions: Suggestion[] }).suggestions;
}

const manyChargers = (count: number): ChargersRepository => ({
  findAll: async (): Promise<ChargerDto[]> =>
    Array.from({ length: count }, (_, index) => ({
      id: index === 0 ? CHARGER_1 : `00000000-0000-4000-8000-00000000000${index}`,
      code: `C-0${index}`,
      name: `Charger ${index}`,
      city: 'London',
      location: 'London',
    })),
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('suggestions on a conflict', () => {
  it('offers the nearest free slot of the same charger first, then other chargers', async () => {
    const { book } = setup();
    await book(USER_A, CHARGER_1, at(10), 2);

    const suggestions = await suggestionsFor(book(USER_B, CHARGER_1, at(10), 2));

    expect(suggestions).toEqual([
      {
        kind: 'NEAREST_FREE_SLOT',
        chargerId: CHARGER_1,
        charger: { code: 'LON-01', name: 'Charger 1', location: 'London' },
        start: iso(at(8)),
        end: iso(at(10)),
      },
      {
        kind: 'OTHER_CHARGER',
        chargerId: CHARGER_2,
        charger: { code: 'LON-02', name: 'Charger 2', location: 'London' },
        start: iso(at(10)),
        end: iso(at(12)),
      },
    ]);
  });

  it('keeps the requested length in every suggestion', async () => {
    const { book } = setup();
    await book(USER_A, CHARGER_1, at(10), 4);

    const suggestions = await suggestionsFor(book(USER_B, CHARGER_1, at(11), 3));

    for (const suggestion of suggestions) {
      expect(Date.parse(suggestion.end) - Date.parse(suggestion.start)).toBe(3 * 3_600_000);
    }
  });

  it('proposes other chargers for exactly the requested time', async () => {
    const { book } = setup();
    await book(USER_A, CHARGER_1, at(10), 3);

    const suggestions = await suggestionsFor(book(USER_B, CHARGER_1, at(11), 2));
    const other = suggestions.find((item) => item.kind === 'OTHER_CHARGER');

    expect(other).toMatchObject({ chargerId: CHARGER_2, start: iso(at(11)), end: iso(at(13)) });
  });

  it('leaves out a charger that is busy at the requested time', async () => {
    const { book } = setup();
    await book(USER_A, CHARGER_1, at(10), 2);
    await book(USER_A, CHARGER_2, at(11), 2);

    const suggestions = await suggestionsFor(book(USER_B, CHARGER_1, at(10), 2));

    expect(suggestions.map((item) => item.kind)).toEqual(['NEAREST_FREE_SLOT']);
  });

  it('still offers a charger that is busy only next to the requested time', async () => {
    const { book } = setup();
    await book(USER_A, CHARGER_1, at(10), 2);
    await book(USER_A, CHARGER_2, at(8), 2);
    await book(USER_A, CHARGER_2, at(12), 2);

    const suggestions = await suggestionsFor(book(USER_B, CHARGER_1, at(10), 2));

    expect(suggestions.some((item) => item.chargerId === CHARGER_2)).toBe(true);
  });

  it('offers at most three other chargers', async () => {
    const { book } = setup(manyChargers(7));
    await book(USER_A, CHARGER_1, at(10), 2);

    const suggestions = await suggestionsFor(book(USER_B, CHARGER_1, at(10), 2));

    expect(suggestions.filter((item) => item.kind === 'OTHER_CHARGER')).toHaveLength(3);
  });

  it('does not suggest the charger that was requested as an "other" one', async () => {
    const { book } = setup();
    await book(USER_A, CHARGER_1, at(10), 2);

    const suggestions = await suggestionsFor(book(USER_B, CHARGER_1, at(10), 2));

    expect(suggestions.filter((item) => item.kind === 'OTHER_CHARGER').map((s) => s.chargerId)).not.toContain(
      CHARGER_1,
    );
  });

  it('has nothing to offer when every charger is busy and the day is full', async () => {
    const { repository, book } = setup();
    // Straight into the repository: one user could not hold this many (see the limit).
    for (const chargerId of [CHARGER_1, CHARGER_2]) {
      for (let day = 8; day <= 12; day += 1) {
        for (const hour of [0, 6, 12, 18]) {
          await repository.create({
            chargerId,
            userId: USER_A,
            startsAt: at(hour, day),
            endsAt: at(hour + 6, day),
          });
        }
      }
    }

    const suggestions = await suggestionsFor(book(USER_B, CHARGER_1, at(10), 2));

    expect(suggestions).toEqual([]);
  });

  it('never suggests a nearest slot that has already started', async () => {
    const { repository, book } = setup();
    // "Now" is 10:00 on Dec 3; the request is for the next hour, which is taken.
    await book(USER_A, CHARGER_1, new Date('2026-12-03T11:00:00Z'), 2);

    const suggestions = await suggestionsFor(book(USER_B, CHARGER_1, new Date('2026-12-03T11:00:00Z'), 2));
    const nearest = suggestions.find((item) => item.kind === 'NEAREST_FREE_SLOT');

    expect(Date.parse(nearest!.start)).toBeGreaterThan(NOW.getTime());
    expect(repository.rows).toHaveLength(1);
  });

  it('suggests nothing about the same charger when its details are unknown', async () => {
    const { book } = setup({ findAll: async () => [] });
    await book(USER_A, CHARGER_1, at(10), 2);

    expect(await suggestionsFor(book(USER_B, CHARGER_1, at(10), 2))).toEqual([]);
  });

  it('does not store anything when the request conflicts', async () => {
    const { repository, book } = setup();
    await book(USER_A, CHARGER_1, at(10), 2);

    await book(USER_B, CHARGER_1, at(10), 2).catch(() => undefined);

    expect(repository.rows).toHaveLength(1);
  });

  it('keeps the conflict when looking for suggestions fails', async () => {
    const errorLog = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const failing: ChargersRepository = { findAll: vi.fn().mockRejectedValue(new Error('db down')) };
    const { book } = setup(failing);
    await book(USER_A, CHARGER_1, at(10), 2);

    const suggestions = await suggestionsFor(book(USER_B, CHARGER_1, at(10), 2));

    expect(suggestions).toEqual([]);
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  it('passes other database failures on without suggestions', async () => {
    const { repository, service } = setup();
    vi.spyOn(repository, 'create').mockRejectedValue(new Error('connection lost'));

    await expect(service.create(USER_A, { chargerId: CHARGER_1, start: at(10), hours: 1 })).rejects.toThrow(
      'connection lost',
    );
  });

  it('turns a missing charger into the database error, not into a conflict', async () => {
    const { book } = setup();

    const error = await book(USER_A, '99999999-9999-4999-8999-999999999999', at(10), 1).catch(
      (e: unknown) => e,
    );

    expect(error).not.toBeInstanceOf(ConflictError);
  });
});

describe('409 response with suggestions', () => {
  const appWithMemory = () => {
    const repository = new InMemoryReservations();
    const app = buildApp(undefined, undefined, { reservations: repository, chargers: MEMORY_CHARGERS });
    return { app, repository };
  };
  const book = (
    app: ReturnType<typeof buildApp>,
    user: string,
    chargerId: string,
    start: string,
    hours: number,
  ) =>
    request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(user))
      .send({ chargerId, start, hours });

  it('sends the suggestions in details.suggestions', async () => {
    const { app } = appWithMemory();
    await book(app, USER_A, CHARGER_1, '2026-12-10T10:00:00Z', 2);

    const res = await book(app, USER_B, CHARGER_1, '2026-12-10T10:00:00Z', 2);

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      code: 'SLOT_TAKEN',
      message: expect.any(String),
      details: {
        suggestions: [
          { kind: 'NEAREST_FREE_SLOT', chargerId: CHARGER_1, start: '2026-12-10T08:00:00.000Z' },
          { kind: 'OTHER_CHARGER', chargerId: CHARGER_2, start: '2026-12-10T10:00:00.000Z' },
        ],
      },
    });
  });

  it('can be booked straight from a suggestion', async () => {
    const { app } = appWithMemory();
    await book(app, USER_A, CHARGER_1, '2026-12-10T10:00:00Z', 2);
    const conflict = await book(app, USER_B, CHARGER_1, '2026-12-10T10:00:00Z', 2);

    for (const suggestion of conflict.body.details.suggestions as Suggestion[]) {
      const res = await book(app, USER_B, suggestion.chargerId, suggestion.start, 2);
      expect(res.status, `${suggestion.kind} at ${suggestion.start}`).toBe(201);
    }
  });

  it('does not reveal who holds the conflicting reservation', async () => {
    const { app } = appWithMemory();
    await book(app, USER_A, CHARGER_1, '2026-12-10T10:00:00Z', 2);

    const res = await book(app, USER_B, CHARGER_1, '2026-12-10T10:00:00Z', 2);

    expect(JSON.stringify(res.body)).not.toContain(USER_A);
  });
});
