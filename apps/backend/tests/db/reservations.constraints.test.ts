import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/db/client.js';
import { isForeignKeyViolation, isSlotTaken } from '../../src/db/errors.js';
import {
  createTestPrisma,
  isCheckViolation,
  prepareChargers,
  resetReservations,
  withPgClient,
} from '../helpers/db.js';

let prisma: PrismaClient;
let chargerIds: Record<string, string>;

const at = (hour: number, day = 20) => new Date(Date.UTC(2026, 11, day, hour));

function reserve(code: string, start: Date, end: Date) {
  return prisma.reservation.create({
    data: { chargerId: chargerIds[code]!, userId: 'user-1', startsAt: start, endsAt: end },
  });
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('Expected the insert to be rejected');
    },
    (error: unknown) => error,
  );
}

beforeAll(async () => {
  prisma = createTestPrisma();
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

describe('no overlap on one charger', () => {
  it('stores a valid reservation', async () => {
    const stored = await reserve('LON-01', at(10), at(12));

    expect(stored.startsAt).toEqual(at(10));
    expect(stored.endsAt).toEqual(at(12));
    expect(stored.planId).toBeNull();
    expect(stored.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it.each([
    ['the same slot', 10, 12],
    ['an overlap at the start', 9, 11],
    ['an overlap at the end', 11, 13],
    ['a slot inside', 11, 12],
    ['a slot containing it', 9, 14],
  ])('rejects %s', async (_name, start, end) => {
    await reserve('LON-01', at(10), at(12));

    const error = await rejectionOf(reserve('LON-01', at(start), at(end)));

    expect(isSlotTaken(error)).toBe(true);
    expect(isCheckViolation(error)).toBe(false);
  });

  it('allows a reservation that starts exactly when another ends', async () => {
    await reserve('LON-01', at(10), at(12));

    await expect(reserve('LON-01', at(12), at(14))).resolves.toBeDefined();
  });

  it('allows a reservation that ends exactly when another starts', async () => {
    await reserve('LON-01', at(12), at(14));

    await expect(reserve('LON-01', at(10), at(12))).resolves.toBeDefined();
  });

  it('allows the same time on another charger', async () => {
    await reserve('LON-01', at(10), at(12));

    await expect(reserve('LON-02', at(10), at(12))).resolves.toBeDefined();
    await expect(reserve('MAN-01', at(10), at(12))).resolves.toBeDefined();
  });

  it('allows the same hours on another day', async () => {
    await reserve('LON-01', at(10, 20), at(12, 20));

    await expect(reserve('LON-01', at(10, 21), at(12, 21))).resolves.toBeDefined();
  });

  it('detects an overlap across midnight', async () => {
    await reserve('LON-01', at(22, 20), at(24, 20));

    const error = await rejectionOf(reserve('LON-01', at(23, 20), at(25, 20)));

    expect(isSlotTaken(error)).toBe(true);
  });

  it('frees the slot when the reservation is deleted', async () => {
    const first = await reserve('LON-01', at(10), at(12));

    await prisma.reservation.delete({ where: { id: first.id } });

    await expect(reserve('LON-01', at(10), at(12))).resolves.toBeDefined();
  });

  it('lets exactly one of two simultaneous requests for the same slot win', async () => {
    const results = await Promise.allSettled([
      reserve('LON-01', at(10), at(12)),
      reserve('LON-01', at(10), at(12)),
    ]);

    const rejected = results.filter((result) => result.status === 'rejected');
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(isSlotTaken((rejected[0] as PromiseRejectedResult).reason)).toBe(true);
    expect(await prisma.reservation.count()).toBe(1);
  });
});

describe('time rules enforced by the database', () => {
  it('accepts lengths from 1 to 6 hours', async () => {
    await expect(reserve('LON-01', at(1), at(2))).resolves.toBeDefined();
    await expect(reserve('LON-01', at(3), at(9))).resolves.toBeDefined();
  });

  it.each([
    ['end before start', 12, 10],
    ['zero length', 10, 10],
    ['more than 6 hours', 8, 15],
  ])('rejects %s', async (_name, start, end) => {
    const error = await rejectionOf(reserve('LON-01', at(start), at(end)));

    expect(isCheckViolation(error)).toBe(true);
    expect(isSlotTaken(error)).toBe(false);
  });

  it('rejects a start that is not on a full or half hour', async () => {
    const error = await rejectionOf(
      reserve('LON-01', new Date('2026-12-20T10:15:00Z'), new Date('2026-12-20T12:15:00Z')),
    );

    expect(isCheckViolation(error)).toBe(true);
  });

  it('accepts a start and an end on the half hour', async () => {
    const stored = await reserve(
      'LON-01',
      new Date('2026-12-20T10:30:00Z'),
      new Date('2026-12-20T12:30:00Z'),
    );

    expect(stored.startsAt).toEqual(new Date('2026-12-20T10:30:00Z'));
    expect(stored.endsAt).toEqual(new Date('2026-12-20T12:30:00Z'));
  });

  it.each([
    ['one and a half hours', '2026-12-20T10:30:00Z', '2026-12-20T12:00:00Z'],
    ['half an hour', '2026-12-20T10:00:00Z', '2026-12-20T10:30:00Z'],
    ['two and a half hours', '2026-12-20T10:00:00Z', '2026-12-20T12:30:00Z'],
  ])('rejects a length of %s', async (_name, start, end) => {
    const error = await rejectionOf(reserve('LON-01', new Date(start), new Date(end)));

    expect(isCheckViolation(error)).toBe(true);
  });

  it('detects an overlap of half an hour', async () => {
    await reserve('LON-01', at(10), at(12));

    const error = await rejectionOf(
      reserve('LON-01', new Date('2026-12-20T11:30:00Z'), new Date('2026-12-20T12:30:00Z')),
    );

    expect(isSlotTaken(error)).toBe(true);
  });

  it('allows a reservation that starts on the half hour right after another one ends', async () => {
    await reserve('LON-01', new Date('2026-12-20T10:30:00Z'), new Date('2026-12-20T11:30:00Z'));

    await expect(
      reserve('LON-01', new Date('2026-12-20T11:30:00Z'), new Date('2026-12-20T12:30:00Z')),
    ).resolves.toBeDefined();
  });

  it('rejects an end that is not on a full hour', async () => {
    const error = await rejectionOf(reserve('LON-01', at(10), new Date('2026-12-20T12:30:00Z')));

    expect(isCheckViolation(error)).toBe(true);
  });

  it('rejects a start a quarter past', async () => {
    const error = await rejectionOf(
      reserve('LON-01', new Date('2026-12-20T10:45:00Z'), new Date('2026-12-20T12:45:00Z')),
    );

    expect(isCheckViolation(error)).toBe(true);
  });

  it('rejects a start with seconds or milliseconds', async () => {
    const withSeconds = await rejectionOf(reserve('LON-01', new Date('2026-12-20T10:00:01Z'), at(12)));
    const withMillis = await rejectionOf(reserve('LON-01', new Date('2026-12-20T10:00:00.500Z'), at(12)));

    expect(isCheckViolation(withSeconds)).toBe(true);
    expect(isCheckViolation(withMillis)).toBe(true);
  });

  it('checks the half hour in absolute time, whatever the session time zone', async () => {
    // 10:00 UTC is 15:30 in India, 10:15 UTC would be 15:45: only absolute time decides.
    await withPgClient(async (client) => {
      await client.query("SET TIME ZONE 'Asia/Kolkata'");
      await expect(
        client.query(
          `INSERT INTO reservations (charger_id, user_id, starts_at, ends_at)
           VALUES ($1, 'user-1', '2026-12-20T10:00:00Z', '2026-12-20T12:00:00Z')`,
          [chargerIds['LON-01']],
        ),
      ).resolves.toBeDefined();
      await expect(
        client.query(
          `INSERT INTO reservations (charger_id, user_id, starts_at, ends_at)
           VALUES ($1, 'user-1', '2026-12-21T10:15:00Z', '2026-12-21T12:15:00Z')`,
          [chargerIds['LON-01']],
        ),
      ).rejects.toMatchObject({ code: '23514' });
    });
  });
});

describe('references', () => {
  it('rejects a reservation for a charger that does not exist', async () => {
    const error = await rejectionOf(
      prisma.reservation.create({
        data: {
          chargerId: '00000000-0000-0000-0000-000000000000',
          userId: 'user-1',
          startsAt: at(10),
          endsAt: at(12),
        },
      }),
    );

    expect(isForeignKeyViolation(error)).toBe(true);
  });

  it('does not allow deleting a charger that has reservations', async () => {
    await reserve('LON-01', at(10), at(12));

    await expect(prisma.charger.delete({ where: { code: 'LON-01' } })).rejects.toBeDefined();
    expect(await prisma.charger.count({ where: { code: 'LON-01' } })).toBe(1);
  });

  it('stores an optional plan id', async () => {
    const planId = '11111111-1111-1111-1111-111111111111';

    const stored = await prisma.reservation.create({
      data: { chargerId: chargerIds['LON-01']!, userId: 'u', planId, startsAt: at(10), endsAt: at(11) },
    });

    expect(stored.planId).toBe(planId);
  });
});

describe('seed', () => {
  it('creates twelve chargers in three cities and can be run again safely', async () => {
    await prepareChargers(prisma);
    await prepareChargers(prisma);

    const chargers = await prisma.charger.findMany();

    expect(chargers).toHaveLength(12);
    expect(new Set(chargers.map((charger) => charger.location)).size).toBe(3);
    expect(chargers.map((charger) => charger.code).sort()).toEqual([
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

  it('gives every charger a city, and chargers in one location share it', async () => {
    const chargers = await prisma.charger.findMany();

    expect(chargers.every((charger) => charger.city.length > 0)).toBe(true);
    expect(new Set(chargers.map((charger) => charger.city))).toEqual(
      new Set(['London', 'Manchester', 'Edinburgh']),
    );
    const prefixes: Record<string, string> = { London: 'LON', Manchester: 'MAN', Edinburgh: 'EDI' };
    for (const charger of chargers) {
      expect(charger.code.startsWith(prefixes[charger.city]!)).toBe(true);
    }
    expect(chargers.filter((charger) => charger.city === 'London')).toHaveLength(4);
  });

  it('restores a changed city as well as a changed name', async () => {
    await prisma.charger.update({ where: { code: 'MAN-02' }, data: { city: 'Gdańsk' } });

    await prepareChargers(prisma);

    expect((await prisma.charger.findUniqueOrThrow({ where: { code: 'MAN-02' } })).city).toBe('Manchester');
  });

  it('does not accept a charger without a city', async () => {
    await expect(
      withPgClient((client) =>
        client.query("INSERT INTO chargers (code, name, location) VALUES ('X-1', 'x', 'x')"),
      ),
    ).rejects.toThrow(/city/);
  });

  it('updates a changed name or location instead of duplicating', async () => {
    await prisma.charger.update({ where: { code: 'LON-01' }, data: { name: 'Zmieniona' } });

    await prepareChargers(prisma);

    const charger = await prisma.charger.findUniqueOrThrow({ where: { code: 'LON-01' } });
    expect(charger.name).toBe('Charger 1');
    expect(await prisma.charger.count()).toBe(12);
  });
});
