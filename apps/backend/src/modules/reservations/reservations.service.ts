import { isSlotTaken } from '../../db/errors.js';
import { ConflictError } from '../../shared/errors/ConflictError.js';
import { DomainError } from '../../shared/errors/DomainError.js';
import { NotFoundError } from '../../shared/errors/NotFoundError.js';
import { logger } from '../../shared/logger.js';
import type { ChargersRepository } from '../chargers/chargers.repository.js';
import { DAY_MS, HOUR_MS, MAX_RESERVATION_AHEAD_DAYS } from './reservations.constants.js';
import { SUGGESTION_HORIZON_HOURS, findNearestFreeStart } from './reservations.suggestions.js';
import type { CreateReservationBody } from './reservations.schema.js';
import type { ReservationsRepository } from './reservations.repository.js';
import type {
  CalendarEntry,
  ChargerSummary,
  ReservationDto,
  ReservationRecord,
  Suggestion,
} from './reservations.types.js';

const MAX_OTHER_CHARGER_SUGGESTIONS = 3;

export class ReservationsService {
  constructor(
    private readonly repository: ReservationsRepository,
    private readonly chargers: ChargersRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async create(userId: string, { chargerId, start, hours }: CreateReservationBody): Promise<ReservationDto> {
    if (start.getTime() <= this.now().getTime()) {
      throw new DomainError('IN_PAST', 'The reservation must start in the future');
    }
    const latestStart = this.latestStart();
    if (start.getTime() > latestStart.getTime()) {
      throw new DomainError(
        'TOO_FAR',
        `The reservation cannot start more than ${MAX_RESERVATION_AHEAD_DAYS} days ahead`,
        { latestStart: latestStart.toISOString() },
      );
    }

    // Overlaps and unknown chargers are rejected by the database, which is the only place
    // that can decide it reliably when requests arrive at the same time.
    const endsAt = new Date(start.getTime() + hours * HOUR_MS);
    try {
      const created = await this.repository.create({ chargerId, userId, startsAt: start, endsAt });
      return toDto(created);
    } catch (error) {
      if (!isSlotTaken(error)) throw error;
      const suggestions = await this.suggest(chargerId, start, endsAt, hours);
      throw new ConflictError('SLOT_TAKEN', 'The charger is already reserved in the requested time', {
        suggestions,
      });
    }
  }

  private latestStart(): Date {
    return new Date(this.now().getTime() + MAX_RESERVATION_AHEAD_DAYS * DAY_MS);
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

  // Advice only: if looking for alternatives fails, the conflict is still reported without them.
  private async suggest(
    chargerId: string,
    start: Date,
    end: Date,
    hours: number,
  ): Promise<Suggestion[]> {
    try {
      const [allChargers, nearest, busyNow] = await Promise.all([
        this.chargers.findAll(),
        this.nearestFreeSlot(chargerId, start, hours),
        this.repository.findOverlapping(start, end),
      ]);
      const summaryOf = (id: string): ChargerSummary | undefined => {
        const found = allChargers.find((charger) => charger.id === id);
        return found && { code: found.code, name: found.name, location: found.location };
      };

      const suggestions: Suggestion[] = [];
      const own = summaryOf(chargerId);
      if (nearest && own) {
        suggestions.push({
          kind: 'NEAREST_FREE_SLOT',
          chargerId,
          charger: own,
          start: nearest.toISOString(),
          end: new Date(nearest.getTime() + hours * HOUR_MS).toISOString(),
        });
      }

      const busyChargers = new Set(busyNow.map((record) => record.chargerId));
      allChargers
        .filter((charger) => charger.id !== chargerId && !busyChargers.has(charger.id))
        .slice(0, MAX_OTHER_CHARGER_SUGGESTIONS)
        .forEach((charger) =>
          suggestions.push({
            kind: 'OTHER_CHARGER',
            chargerId: charger.id,
            charger: { code: charger.code, name: charger.name, location: charger.location },
            start: start.toISOString(),
            end: end.toISOString(),
          }),
        );
      return suggestions;
    } catch (error) {
      logger.error('Could not build reservation suggestions', error);
      return [];
    }
  }

  private async nearestFreeSlot(chargerId: string, start: Date, hours: number): Promise<Date | null> {
    const margin = SUGGESTION_HORIZON_HOURS * HOUR_MS;
    const busy = await this.repository.findByCharger(
      chargerId,
      new Date(start.getTime() - margin),
      new Date(start.getTime() + hours * HOUR_MS + margin),
    );
    return findNearestFreeStart(
      busy,
      start,
      hours,
      this.now(),
      SUGGESTION_HORIZON_HOURS,
      this.latestStart(),
    );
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
