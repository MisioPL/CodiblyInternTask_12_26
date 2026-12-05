import type { PrismaClient } from '../../db/client.js';
import type { NewReservation, ReservationRecord } from './reservations.types.js';

export interface ReservationsRepository {
  create(reservation: NewReservation): Promise<ReservationRecord>;
  findByUser(userId: string): Promise<ReservationRecord[]>;
  // Everyone's reservations that overlap the half-open range [from, to).
  findOverlapping(from: Date, to: Date): Promise<ReservationRecord[]>;
  // Reservations of one charger that overlap the half-open range [from, to).
  findByCharger(chargerId: string, from: Date, to: Date): Promise<ReservationRecord[]>;
  // Returns false when the user has no such reservation.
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

  async deleteOwned(id: string, userId: string): Promise<boolean> {
    const { count } = await this.prisma.reservation.deleteMany({ where: { id, userId } });
    return count > 0;
  }
}
