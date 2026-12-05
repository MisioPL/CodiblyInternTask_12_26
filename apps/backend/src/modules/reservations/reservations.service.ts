import { DomainError } from '../../shared/errors/DomainError.js';
import { NotFoundError } from '../../shared/errors/NotFoundError.js';
import { HOUR_MS } from './reservations.constants.js';
import type { CreateReservationBody } from './reservations.schema.js';
import type { ReservationsRepository } from './reservations.repository.js';
import type { CalendarEntry, ReservationDto, ReservationRecord } from './reservations.types.js';

export class ReservationsService {
  constructor(
    private readonly repository: ReservationsRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async create(userId: string, { chargerId, start, hours }: CreateReservationBody): Promise<ReservationDto> {
    if (start.getTime() <= this.now().getTime()) {
      throw new DomainError('IN_PAST', 'The reservation must start in the future');
    }

    // Overlaps and unknown chargers are rejected by the database, which is the only place
    // that can decide it reliably when requests arrive at the same time.
    const created = await this.repository.create({
      chargerId,
      userId,
      startsAt: start,
      endsAt: new Date(start.getTime() + hours * HOUR_MS),
    });
    return toDto(created);
  }

  async listMine(userId: string): Promise<ReservationDto[]> {
    return (await this.repository.findByUser(userId)).map(toDto);
  }

  async calendar(userId: string, from: Date, to: Date): Promise<CalendarEntry[]> {
    const records = await this.repository.findOverlapping(from, to);
    return records.map((record) => toCalendarEntry(record, userId));
  }

  // A reservation of somebody else looks the same as one that does not exist.
  async cancel(userId: string, id: string): Promise<void> {
    if (!(await this.repository.deleteOwned(id, userId))) {
      throw new NotFoundError('Reservation not found');
    }
  }
}

function toDto(record: ReservationRecord): ReservationDto {
  return {
    id: record.id,
    chargerId: record.chargerId,
    charger: record.charger,
    start: record.startsAt.toISOString(),
    end: record.endsAt.toISOString(),
    hours: (record.endsAt.getTime() - record.startsAt.getTime()) / HOUR_MS,
    planId: record.planId,
    createdAt: record.createdAt.toISOString(),
  };
}

function toCalendarEntry(record: ReservationRecord, userId: string): CalendarEntry {
  const mine = record.userId === userId;
  return {
    ...(mine && { id: record.id }),
    chargerId: record.chargerId,
    start: record.startsAt.toISOString(),
    end: record.endsAt.toISOString(),
    mine,
  };
}
