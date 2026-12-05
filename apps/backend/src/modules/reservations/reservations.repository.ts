import type { PrismaClient } from '../../db/client.js';
import type { NewReservation, ReservationRecord } from './reservations.types.js';

export interface ReservationsRepository {
  create(reservation: NewReservation): Promise<ReservationRecord>;
  // All of them or none: if one part cannot be saved, nothing is. They share `planId`.
  createPlan(planId: string, parts: NewReservation[]): Promise<ReservationRecord[]>;
  findByUser(userId: string): Promise<ReservationRecord[]>;
  // Everyone's reservations that overlap the half-open range [from, to).
  findOverlapping(from: Date, to: Date): Promise<ReservationRecord[]>;
  // Reservations of one charger that overlap the half-open range [from, to).
  findByCharger(chargerId: string, from: Date, to: Date): Promise<ReservationRecord[]>;
  // Returns false when the user has no such reservation. A reservation that belongs to a plan
  // takes all the other parts of the plan with it.
  deleteOwned(id: string, userId: string): Promise<boolean>;
}

const withCharger = { charger: { select: { code: true, name: true, location: true } } } as const;

export class PrismaReservationsRepository implements ReservationsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(reservation: NewReservation): Promise<ReservationRecord> {
    return this.prisma.reservation.create({ data: reservation, include: withCharger });
  }

  findByUser(userId: string): Promise<ReservationRecord[]> {
    return this.prisma.reservation.findMany({
      where: { userId },
      include: withCharger,
      orderBy: { startsAt: 'asc' },
    });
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

  // The parts are saved one after another in the order given, which the service makes the order
  // of time. Two plans that wait for each other would need to hold what the other wants later,
  // and that is impossible when both go through their parts from the earliest to the latest.
  createPlan(planId: string, parts: NewReservation[]): Promise<ReservationRecord[]> {
    return this.prisma.$transaction(
      parts.map((part) =>
        this.prisma.reservation.create({ data: { ...part, planId }, include: withCharger }),
      ),
    );
  }

  async deleteOwned(id: string, userId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.reservation.findFirst({
        where: { id, userId },
        select: { planId: true },
      });
      if (!found) return false;
      const where = found.planId ? { planId: found.planId, userId } : { id, userId };
      await tx.reservation.deleteMany({ where });
      return true;
    });
  }
}
