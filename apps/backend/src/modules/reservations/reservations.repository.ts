import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../db/client.js';
import type { NewReservation, PlanPart, ReservationRecord } from './reservations.types.js';

export interface ReservationsRepository {
  create(reservation: NewReservation): Promise<ReservationRecord>;
  // All of them or none: if one part cannot be saved, nothing is. They share `planId`.
  createPlan(planId: string, parts: NewReservation[]): Promise<ReservationRecord[]>;
  // One page of the user's reservations, earliest first, with how many there are in all.
  findByUser(
    userId: string,
    page: { limit: number; offset: number },
  ): Promise<{ records: ReservationRecord[]; total: number }>;
  // Every part of the given plans of the user, to number the parts.
  findPlanParts(userId: string, planIds: string[]): Promise<PlanPart[]>;
  // Everyone's reservations that overlap the half-open range [from, to).
  findOverlapping(from: Date, to: Date): Promise<ReservationRecord[]>;
  // Reservations of one charger that overlap the half-open range [from, to).
  findByCharger(chargerId: string, from: Date, to: Date): Promise<ReservationRecord[]>;
  // The user's own reservation, or null when there is none with that id.
  findOwned(id: string, userId: string): Promise<ReservationRecord | null>;
  // Returns false when the user has no such reservation. A reservation that belongs to a plan
  // takes the other parts of the plan with it; with `startingAfter` only the parts that start
  // later than that are removed, so a part that has begun stays.
  deleteOwned(id: string, userId: string, startingAfter?: Date): Promise<boolean>;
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

const withCharger = { charger: { select: { code: true, name: true, location: true } } } as const;

export class PrismaReservationsRepository implements ReservationsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(reservation: NewReservation): Promise<ReservationRecord> {
    return this.prisma.$transaction(async (tx) => {
      await lockChargers(tx, [reservation.chargerId]);
      return tx.reservation.create({ data: reservation, include: withCharger });
    });
  }

  async findByUser(
    userId: string,
    { limit, offset }: { limit: number; offset: number },
  ): Promise<{ records: ReservationRecord[]; total: number }> {
    const [records, total] = await this.prisma.$transaction([
      this.prisma.reservation.findMany({
        where: { userId },
        include: withCharger,
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        take: limit,
        skip: offset,
      }),
      this.prisma.reservation.count({ where: { userId } }),
    ]);
    return { records, total };
  }

  async findPlanParts(userId: string, planIds: string[]): Promise<PlanPart[]> {
    if (planIds.length === 0) return [];
    const rows = await this.prisma.reservation.findMany({
      where: { userId, planId: { in: planIds } },
      select: { id: true, planId: true, startsAt: true },
    });
    return rows.flatMap((row) => (row.planId === null ? [] : [{ ...row, planId: row.planId }]));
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
  createPlan(planId: string, parts: NewReservation[]): Promise<ReservationRecord[]> {
    return this.prisma.$transaction(async (tx) => {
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

  findOwned(id: string, userId: string): Promise<ReservationRecord | null> {
    return this.prisma.reservation.findFirst({ where: { id, userId }, include: withCharger });
  }

  async deleteOwned(id: string, userId: string, startingAfter?: Date): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.reservation.findFirst({
        where: { id, userId },
        select: { planId: true },
      });
      if (!found) return false;
      const owned = found.planId ? { planId: found.planId, userId } : { id, userId };
      await tx.reservation.deleteMany({
        where: startingAfter ? { ...owned, startsAt: { gt: startingAfter } } : owned,
      });
      return true;
    });
  }
}
