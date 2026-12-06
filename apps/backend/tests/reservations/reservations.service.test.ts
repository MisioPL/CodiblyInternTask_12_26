import { describe, expect, it, vi } from 'vitest';
import { ReservationsService } from '../../src/modules/reservations/reservations.service.js';
import { DomainError } from '../../src/shared/errors/DomainError.js';
import { NotFoundError } from '../../src/shared/errors/NotFoundError.js';
import { ConflictError } from '../../src/shared/errors/ConflictError.js';
import {
  CHARGER_1,
  CHARGER_2,
  InMemoryReservations,
  MEMORY_CHARGERS,
  USER_A,
  USER_B,
} from '../helpers/memoryReservations.js';

const NOW = new Date('2026-12-03T10:00:00Z');

function setup() {
  const repository = new InMemoryReservations();
  const service = new ReservationsService(repository, MEMORY_CHARGERS, () => NOW);
  const book = (userId: string, chargerId: string, start: string, hours: number) =>
    service.create(userId, { chargerId, start: new Date(start), hours });
  return { repository, service, book };
}

describe('ReservationsService.create', () => {
  it('stores the reservation and computes the end from the hours', async () => {
    const { book, repository } = setup();

    const created = await book(USER_A, CHARGER_1, '2026-12-10T10:00:00Z', 3);

    expect(created).toMatchObject({
      chargerId: CHARGER_1,
      charger: { code: 'LON-01' },
      start: '2026-12-10T10:00:00.000Z',
      end: '2026-12-10T13:00:00.000Z',
      hours: 3,
      planId: null,
    });
    expect(repository.rows).toHaveLength(1);
    expect(repository.rows[0]!.userId).toBe(USER_A);
  });

  it('rejects a start in the past with IN_PAST', async () => {
    const { book, repository } = setup();

    const error = await book(USER_A, CHARGER_1, '2026-12-03T09:00:00Z', 1).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('IN_PAST');
    expect(repository.rows).toHaveLength(0);
  });

  it('stores a half-hour start and computes the end from it', async () => {
    const { book } = setup();

    const created = await book(USER_A, CHARGER_1, '2026-12-10T10:30:00Z', 3);

    expect(created).toMatchObject({
      start: '2026-12-10T10:30:00.000Z',
      end: '2026-12-10T13:30:00.000Z',
      hours: 3,
    });
  });

  it('accepts the next half hour after now', async () => {
    const { book } = setup();

    await expect(book(USER_A, CHARGER_1, '2026-12-03T10:30:00Z', 1)).resolves.toBeDefined();
  });

  it('treats a start exactly now as the past', async () => {
    const { book } = setup();

    await expect(book(USER_A, CHARGER_1, '2026-12-03T10:00:00Z', 1)).rejects.toMatchObject({
      code: 'IN_PAST',
    });
  });

  it('accepts the next full hour after now', async () => {
    const { book } = setup();

    await expect(book(USER_A, CHARGER_1, '2026-12-03T11:00:00Z', 1)).resolves.toBeDefined();
  });

  it('uses the current time of the clock it was given', async () => {
    const repository = new InMemoryReservations();
    let current = new Date('2026-12-03T10:00:00Z');
    const service = new ReservationsService(repository, MEMORY_CHARGERS, () => current);
    const input = { chargerId: CHARGER_1, start: new Date('2026-12-03T12:00:00Z'), hours: 1 };

    await expect(service.create(USER_A, input)).resolves.toBeDefined();
    current = new Date('2026-12-03T13:00:00Z');
    await expect(service.create(USER_A, { ...input, chargerId: CHARGER_2 })).rejects.toMatchObject({
      code: 'IN_PAST',
    });
  });

  describe('limit on how far ahead', () => {
    // 31 days after NOW (2026-12-03T10:00Z).
    const LATEST = '2027-01-03T10:00:00Z';

    it('accepts a start exactly 31 days ahead', async () => {
      const { book } = setup();

      await expect(book(USER_A, CHARGER_1, LATEST, 2)).resolves.toMatchObject({
        start: '2027-01-03T10:00:00.000Z',
      });
    });

    it('rejects a start later than that with TOO_FAR and says the latest allowed start', async () => {
      const { book, repository } = setup();

      const error = await book(USER_A, CHARGER_1, '2027-01-03T11:00:00Z', 2).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(DomainError);
      expect(error).toMatchObject({
        code: 'TOO_FAR',
        details: { latestStart: '2027-01-03T10:00:00.000Z' },
      });
      expect(repository.rows).toHaveLength(0);
    });

    it('rejects a start years ahead', async () => {
      const { book } = setup();

      await expect(book(USER_A, CHARGER_1, '2099-01-01T10:00:00Z', 1)).rejects.toMatchObject({
        code: 'TOO_FAR',
      });
    });

    it('moves with the clock', async () => {
      const repository = new InMemoryReservations();
      let current = new Date('2026-12-03T10:00:00Z');
      const service = new ReservationsService(repository, MEMORY_CHARGERS, () => current);
      const input = { chargerId: CHARGER_1, start: new Date('2027-01-10T10:00:00Z'), hours: 1 };

      await expect(service.create(USER_A, input)).rejects.toMatchObject({ code: 'TOO_FAR' });
      current = new Date('2026-12-10T10:00:00Z');
      await expect(service.create(USER_A, input)).resolves.toBeDefined();
    });

    it('does not suggest a slot beyond the limit when the conflict is at the edge', async () => {
      const { book } = setup();
      await book(USER_A, CHARGER_1, '2027-01-03T04:00:00Z', 6);
      await book(USER_A, CHARGER_1, LATEST, 2);

      const error = await book(USER_B, CHARGER_1, LATEST, 2).catch((e: unknown) => e);

      // 12:00 is the closest free slot, but starts after the limit, so 02:00 is offered.
      const suggestions = (error as ConflictError).details as {
        suggestions: { kind: string; start: string }[];
      };
      const nearest = suggestions.suggestions.find((item) => item.kind === 'NEAREST_FREE_SLOT');
      expect(nearest?.start).toBe('2027-01-03T02:00:00.000Z');
    });
  });

  it('reports a taken slot as a SLOT_TAKEN conflict', async () => {
    const { book } = setup();
    await book(USER_A, CHARGER_1, '2026-12-10T10:00:00Z', 2);

    const error = await book(USER_B, CHARGER_1, '2026-12-10T11:00:00Z', 2).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe('SLOT_TAKEN');
  });

  it('does not check the past before handing over to the database for valid starts', async () => {
    const create = vi.fn().mockRejectedValue(new Error('boom'));
    const service = new ReservationsService(
      {
        create,
        createPlan: vi.fn(),
        findByUser: vi.fn(),
        findPlanParts: vi.fn(),
        findOverlapping: vi.fn(),
        findByCharger: vi.fn(),
        findOwned: vi.fn(),
        deleteOwned: vi.fn(),
      },
      MEMORY_CHARGERS,
      () => NOW,
    );

    await expect(
      service.create(USER_A, { chargerId: CHARGER_1, start: new Date('2026-12-10T10:00:00Z'), hours: 1 }),
    ).rejects.toThrow('boom');
    expect(create).toHaveBeenCalledTimes(1);
  });
});

const PAGE = { limit: 50, offset: 0 };

describe('ReservationsService.listMine', () => {
  it('returns only the user’s reservations sorted by start', async () => {
    const { book, service } = setup();
    await book(USER_A, CHARGER_1, '2026-12-12T10:00:00Z', 1);
    await book(USER_B, CHARGER_2, '2026-12-11T10:00:00Z', 1);
    await book(USER_A, CHARGER_2, '2026-12-10T10:00:00Z', 2);

    const mine = await service.listMine(USER_A, PAGE);

    expect(mine.reservations.map((item) => item.start)).toEqual([
      '2026-12-10T10:00:00.000Z',
      '2026-12-12T10:00:00.000Z',
    ]);
    expect(mine.reservations[0]!.hours).toBe(2);
    expect(mine.total).toBe(2);
  });

  it('returns an empty list for a user without reservations', async () => {
    expect(await setup().service.listMine(USER_A, PAGE)).toEqual({
      reservations: [],
      total: 0,
      limit: 50,
      offset: 0,
    });
  });

  it('returns the requested page and the total', async () => {
    const { book, service } = setup();
    await book(USER_A, CHARGER_1, '2026-12-10T10:00:00Z', 1);
    await book(USER_A, CHARGER_1, '2026-12-11T10:00:00Z', 1);
    await book(USER_A, CHARGER_1, '2026-12-12T10:00:00Z', 1);

    const page = await service.listMine(USER_A, { limit: 1, offset: 1 });

    expect(page.reservations.map((item) => item.start)).toEqual(['2026-12-11T10:00:00.000Z']);
    expect(page).toMatchObject({ total: 3, limit: 1, offset: 1 });
  });

  it('numbers the parts of a plan over the whole plan, even when a page holds only one of them', async () => {
    const { service } = setup();
    await service.createPlan(USER_A, {
      parts: [
        { chargerId: CHARGER_1, start: new Date('2026-12-10T10:00:00Z'), hours: 1 },
        { chargerId: CHARGER_1, start: new Date('2026-12-10T14:00:00Z'), hours: 1 },
        { chargerId: CHARGER_1, start: new Date('2026-12-10T18:00:00Z'), hours: 1 },
      ],
    });

    const page = await service.listMine(USER_A, { limit: 1, offset: 2 });

    expect(page.reservations[0]!.plan).toEqual({ part: 3, total: 3 });
  });

  it('gives no plan position to a reservation outside a plan', async () => {
    const { book, service } = setup();
    await book(USER_A, CHARGER_1, '2026-12-10T10:00:00Z', 1);

    expect((await service.listMine(USER_A, PAGE)).reservations[0]!.plan).toBeNull();
  });
});

describe('ReservationsService.calendar', () => {
  const FROM = new Date('2026-12-10T00:00:00Z');
  const TO = new Date('2026-12-11T00:00:00Z');

  it('marks own entries with an id and hides everything about other people', async () => {
    const { book, service } = setup();
    const own = await book(USER_A, CHARGER_1, '2026-12-10T10:00:00Z', 2);
    await book(USER_B, CHARGER_2, '2026-12-10T12:00:00Z', 1);

    const entries = await service.calendar(USER_A, FROM, TO);

    expect(entries).toEqual([
      {
        id: own.id,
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
    expect(JSON.stringify(entries[1])).not.toContain(USER_B);
  });

  it('shows the same slot as someone else’s for another viewer', async () => {
    const { book, service } = setup();
    await book(USER_A, CHARGER_1, '2026-12-10T10:00:00Z', 2);

    const [entry] = await service.calendar(USER_B, FROM, TO);

    expect(entry).toMatchObject({ mine: false });
    expect(entry).not.toHaveProperty('id');
  });

  it('includes reservations that cross the edges of the range', async () => {
    const { book, service } = setup();
    await book(USER_A, CHARGER_1, '2026-12-09T22:00:00Z', 4);
    await book(USER_A, CHARGER_2, '2026-12-10T23:00:00Z', 3);

    expect(await service.calendar(USER_A, FROM, TO)).toHaveLength(2);
  });

  it('leaves out reservations that only touch the range', async () => {
    const { book, service } = setup();
    await book(USER_A, CHARGER_1, '2026-12-09T22:00:00Z', 2);
    await book(USER_A, CHARGER_2, '2026-12-11T00:00:00Z', 2);

    expect(await service.calendar(USER_A, FROM, TO)).toEqual([]);
  });
});

describe('ReservationsService.cancel', () => {
  it('removes the user’s own reservation', async () => {
    const { book, service, repository } = setup();
    const own = await book(USER_A, CHARGER_1, '2026-12-10T10:00:00Z', 1);

    await expect(service.cancel(USER_A, own.id)).resolves.toBeUndefined();

    expect(repository.rows).toHaveLength(0);
  });

  it('answers not found for somebody else’s reservation and keeps it', async () => {
    const { book, service, repository } = setup();
    const foreign = await book(USER_B, CHARGER_1, '2026-12-10T10:00:00Z', 1);

    await expect(service.cancel(USER_A, foreign.id)).rejects.toBeInstanceOf(NotFoundError);

    expect(repository.rows).toHaveLength(1);
  });

  it('answers not found for an id that does not exist', async () => {
    await expect(
      setup().service.cancel(USER_A, '99999999-9999-4999-8999-999999999999'),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('cannot cancel the same reservation twice', async () => {
    const { book, service } = setup();
    const own = await book(USER_A, CHARGER_1, '2026-12-10T10:00:00Z', 1);
    await service.cancel(USER_A, own.id);

    await expect(service.cancel(USER_A, own.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
