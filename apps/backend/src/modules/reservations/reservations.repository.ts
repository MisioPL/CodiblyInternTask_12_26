import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../db/client.js';
import { DomainError } from '../../shared/errors/DomainError.js';
import type {
  ActiveQuota,
  NewReservation,
  PlanPart,
  ReservationRecord,
  UserReservations,
} from './reservations.types.js';

// What came of cancelling: done, nothing of the user's with that id, or a reservation that has
// begun (or is over) and so stays.
export type CancelOutcome = 'cancelled' | 'not-found' | 'started';

export interface ReservationsRepository {
  // With a `quota`, saving fails with TOO_MANY_RESERVATIONS when the user would hold more than
  // the quota allows; the count and the insert are one step, so parallel requests cannot pass it.
  create(reservation: NewReservation, quota?: ActiveQuota): Promise<ReservationRecord>;
  // All of them or none: if one part cannot be saved, nothing is. They share `planId`.
  createPlan(planId: string, parts: NewReservation[], quota?: ActiveQuota): Promise<ReservationRecord[]>;
  // One page of the user's reservations, earliest first, with how many there are in all and every
  // part of the plans that appear on the page (a plan can go on over the page's edge), to number
  // the parts. All of it is read from one snapshot, so the page, the total and the numbers agree
  // even while reservations are being made or cancelled.
  findByUser(userId: string, page: { limit: number; offset: number }): Promise<UserReservations>;
  // Everyone's reservations that overlap the half-open range [from, to).
  findOverlapping(from: Date, to: Date): Promise<ReservationRecord[]>;
  // Reservations of one charger that overlap the half-open range [from, to).
  findByCharger(chargerId: string, from: Date, to: Date): Promise<ReservationRecord[]>;
  // Cancels the user's reservation in one step: looking at it and removing it cannot be separated
  // by anything else. One that has begun by `now` stays ('started'). A reservation that belongs to
  // a plan takes the parts of the plan that have not begun with it; the parts that have begun stay.
  cancelOwned(id: string, userId: string, now: Date): Promise<CancelOutcome>;
}

// Two transactions that insert overlapping reservations at the same moment each find the other's
// row while checking the exclusion constraint and wait for it: Postgres breaks that deadlock after
// a second by aborting one of them, which would reach the user as a server error instead of
// "this charger is taken". Taking a lock per charger first makes the second one wait before it
// inserts anything, and then the constraint answers it in the usual way. The locks are taken in
// a fixed order, so transactions with several chargers cannot wait for each other in a circle.
async function lockChargers(tx: Prisma.TransactionClient, chargerIds: string[]): Promise<void> {
  for (const id of [...new Set(chargerIds)].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;
  }
}

// One user's reservations are counted and saved one request at a time, so two requests that
// arrive together cannot both see room for the last place. Taken before the charger locks, always.
async function enforceQuota(
  tx: Prisma.TransactionClient,
  userId: string,
  adding: number,
  quota: ActiveQuota | undefined,
): Promise<void> {
  if (!quota) return;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`user:${userId}`}))`;
  const active = await tx.reservation.count({ where: { userId, endsAt: { gt: quota.now } } });
  if (active + adding > quota.maxActive) {
    throw new DomainError(
      'TOO_MANY_RESERVATIONS',
      `You can hold at most ${quota.maxActive} reservations that have not ended yet`,
      { max: quota.maxActive },
    );
  }
}

const withCharger = { charger: { select: { code: true, name: true, location: true } } } as const;

export class PrismaReservationsRepository implements ReservationsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(reservation: NewReservation, quota?: ActiveQuota): Promise<ReservationRecord> {
    return this.prisma.$transaction(async (tx) => {
      await enforceQuota(tx, reservation.userId, 1, quota);
      await lockChargers(tx, [reservation.chargerId]);
      return tx.reservation.create({ data: reservation, include: withCharger });
    });
  }

  // Repeatable read: the three queries see the same snapshot (the default would let each of them
  // see what was committed in between). It only reads, so it cannot fail on a conflict.
  findByUser(
    userId: string,
    { limit, offset }: { limit: number; offset: number },
  ): Promise<UserReservations> {
    return this.prisma.$transaction(
      async (tx) => {
        const records = await tx.reservation.findMany({
          where: { userId },
          include: withCharger,
          orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
          take: limit,
          skip: offset,
        });
        const total = await tx.reservation.count({ where: { userId } });
        const planIds = [...new Set(records.flatMap((record) => (record.planId ? [record.planId] : [])))];
        const rows =
          planIds.length === 0
            ? []
            : await tx.reservation.findMany({
                where: { userId, planId: { in: planIds } },
                select: { id: true, planId: true, startsAt: true },
              });
        const planParts: PlanPart[] = rows.flatMap((row) =>
          row.planId === null ? [] : [{ ...row, planId: row.planId }],
        );
        return { records, total, planParts };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  findOverlapping(from: Date, to: Date): Promise<ReservationRecord[]> {
    return this.prisma.reservation.findMany({
      where: { startsAt: { lt: to }, endsAt: { gt: from } },
      include: withCharger,
      orderBy: { startsAt: 'asc' },
    });
  }

  findByCharger(chargerId: string, from: Date, to: Date): Promise<ReservationRecord[]> {
    return this.prisma.reservation.findMany({
      where: { chargerId, startsAt: { lt: to }, endsAt: { gt: from } },
      include: withCharger,
      orderBy: { startsAt: 'asc' },
    });
  }

  // All the chargers of the plan are locked first (see lockChargers), then the parts are saved one
  // after another in the order given, which the service makes the order of time.
  createPlan(planId: string, parts: NewReservation[], quota?: ActiveQuota): Promise<ReservationRecord[]> {
    return this.prisma.$transaction(async (tx) => {
      const [first] = parts;
      if (first) await enforceQuota(tx, first.userId, parts.length, quota);
      await lockChargers(
        tx,
        parts.map((part) => part.chargerId),
      );
      const created: ReservationRecord[] = [];
      for (const part of parts) {
        created.push(await tx.reservation.create({ data: { ...part, planId }, include: withCharger }));
      }
      return created;
    });
  }

  cancelOwned(id: string, userId: string, now: Date): Promise<CancelOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.reservation.findFirst({
        where: { id, userId },
        select: { planId: true, startsAt: true },
      });
      if (!found) return 'not-found';
      if (found.startsAt.getTime() <= now.getTime()) return 'started';

      // The deletion itself only touches what has not begun, so it stays right even if the row
      // was changed by somebody else after it was read; `count` says whether anything went.
      const owned = found.planId ? { planId: found.planId, userId } : { id, userId };
      const { count } = await tx.reservation.deleteMany({ where: { ...owned, startsAt: { gt: now } } });
      return count > 0 ? 'cancelled' : 'not-found';
    });
  }
}
