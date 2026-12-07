import { randomUUID } from 'node:crypto';
import { isForeignKeyViolation, isSlotTaken } from '../../db/errors.js';
import { ConflictError } from '../../shared/errors/ConflictError.js';
import { DomainError } from '../../shared/errors/DomainError.js';
import { NotFoundError } from '../../shared/errors/NotFoundError.js';
import { logger } from '../../shared/logger.js';
import { DAY_MS, HOUR_MS } from '../../shared/time.js';
import type { ChargersRepository } from '../chargers/chargers.repository.js';
import { MAX_CHARGING_HOURS } from '../windows/windows.constants.js';
import { MAX_ACTIVE_RESERVATIONS, MAX_RESERVATION_AHEAD_DAYS } from './reservations.constants.js';
import { SUGGESTION_HORIZON_HOURS, findNearestFreeStart } from './reservations.suggestions.js';
import type { CreateReservationBody, CreateReservationPlanBody, ListQuery } from './reservations.schema.js';
import type { ReservationsRepository } from './reservations.repository.js';
import type {
  ActiveQuota,
  CalendarEntry,
  ChargerSummary,
  ReservationDto,
  ReservationPage,
  ReservationPlanDto,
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
    this.assertCanStart(start);

    // Overlaps and unknown chargers are rejected by the database, which is the only place
    // that can decide it reliably when requests arrive at the same time.
    const endsAt = new Date(start.getTime() + hours * HOUR_MS);
    try {
      const created = await this.repository.create(
        { chargerId, userId, startsAt: start, endsAt },
        this.quota(),
      );
      return toDto(created);
    } catch (error) {
      if (isForeignKeyViolation(error)) throw unknownCharger();
      if (!isSlotTaken(error)) throw error;
      const suggestions = await this.suggest(chargerId, start, endsAt, hours);
      throw new ConflictError('SLOT_TAKEN', 'The charger is already reserved in the requested time', {
        suggestions,
      });
    }
  }

  // A plan is a few parts reserved together: all of them are saved or none. The parts must not
  // overlap (one car cannot charge twice at once), must add up to at most 6 hours and, since a
  // plan may change chargers only inside one city, all belong to one city.
  async createPlan(userId: string, { parts }: CreateReservationPlanBody): Promise<ReservationPlanDto> {
    for (const part of parts) this.assertCanStart(part.start);

    const requested = parts.map(({ chargerId, start, hours }) => ({
      chargerId,
      userId,
      startsAt: start,
      endsAt: new Date(start.getTime() + hours * HOUR_MS),
    }));
    const inOrder = [...requested].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    if (
      inOrder.some(
        (part, index) => index > 0 && part.startsAt < (inOrder[index - 1] as (typeof inOrder)[number]).endsAt,
      )
    ) {
      throw new DomainError('INVALID_PLAN', 'The parts of a plan must not overlap');
    }
    const totalHours = parts.reduce((sum, part) => sum + part.hours, 0);
    if (totalHours > MAX_CHARGING_HOURS) {
      throw new DomainError(
        'INVALID_PLAN',
        `A plan can charge for at most ${MAX_CHARGING_HOURS} hours in total`,
      );
    }

    const allChargers = await this.chargers.findAll();
    const cities = new Set(
      requested.map(({ chargerId }) => {
        const charger = allChargers.find((candidate) => candidate.id === chargerId);
        if (!charger) throw unknownCharger();
        return charger.city;
      }),
    );
    if (cities.size > 1) {
      throw new DomainError('INVALID_PLAN', 'All the parts of a plan must be in one city');
    }

    try {
      const planId = randomUUID();
      const created = await this.repository.createPlan(planId, inOrder, this.quota());
      return {
        planId,
        hours: totalHours,
        reservations: created.map((record, index) =>
          toDto(record, { part: index + 1, total: created.length }),
        ),
      };
    } catch (error) {
      if (isForeignKeyViolation(error)) throw unknownCharger();
      if (!isSlotTaken(error)) throw error;
      throw new ConflictError('SLOT_TAKEN', 'A charger is already reserved in one of the requested times', {
        parts: await this.takenParts(requested),
      });
    }
  }

  // Which of the requested parts (by position in the request) collide with an existing
  // reservation. Advice only: if the lookup fails, the conflict is still reported.
  private async takenParts(
    requested: { chargerId: string; startsAt: Date; endsAt: Date }[],
  ): Promise<number[]> {
    try {
      const taken = await Promise.all(
        requested.map(async (part) => {
          const overlapping = await this.repository.findByCharger(part.chargerId, part.startsAt, part.endsAt);
          return overlapping.length > 0;
        }),
      );
      return taken.flatMap((isTaken, index) => (isTaken ? [index] : []));
    } catch (error) {
      logger.error('Could not find the parts of a plan that are taken', error);
      return [];
    }
  }

  private quota(): ActiveQuota {
    return { maxActive: MAX_ACTIVE_RESERVATIONS, now: this.now() };
  }

  private assertCanStart(start: Date): void {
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
  }

  private latestStart(): Date {
    return new Date(this.now().getTime() + MAX_RESERVATION_AHEAD_DAYS * DAY_MS);
  }

  async listMine(userId: string, { limit, offset }: ListQuery): Promise<ReservationPage> {
    // A plan can start on one page and end on the next, so its parts are counted over the whole plan.
    const { records, total, planParts: parts } = await this.repository.findByUser(userId, { limit, offset });
    const reservations = records.map((record) => {
      const siblings = parts
        .filter((part) => part.planId === record.planId)
        .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id));
      const index = siblings.findIndex((part) => part.id === record.id);
      return toDto(record, record.planId && index >= 0 ? { part: index + 1, total: siblings.length } : null);
    });
    return { reservations, total, limit, offset };
  }

  async calendar(userId: string, from: Date, to: Date): Promise<CalendarEntry[]> {
    const records = await this.repository.findOverlapping(from, to);
    return records.map((record) => toCalendarEntry(record, userId));
  }

  // A reservation of somebody else looks the same as one that does not exist. One that has begun
  // (or is over) is history and stays. Cancelling a part of a plan cancels the parts of the plan
  // that have not begun yet.
  async cancel(userId: string, id: string): Promise<void> {
    const outcome = await this.repository.cancelOwned(id, userId, this.now());
    if (outcome === 'not-found') throw new NotFoundError('Reservation not found');
    if (outcome === 'started') {
      throw new DomainError('ALREADY_STARTED', 'A reservation that has started cannot be cancelled');
    }
  }

  // Advice only: if looking for alternatives fails, the conflict is still reported without them.
  private async suggest(chargerId: string, start: Date, end: Date, hours: number): Promise<Suggestion[]> {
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
      // Chargers in the same city come first: those are the ones the driver can actually reach.
      const city = allChargers.find((charger) => charger.id === chargerId)?.city;
      allChargers
        .filter((charger) => charger.id !== chargerId && !busyChargers.has(charger.id))
        .sort((a, b) => Number(b.city === city) - Number(a.city === city))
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
    return findNearestFreeStart(busy, start, hours, this.now(), SUGGESTION_HORIZON_HOURS, this.latestStart());
  }
}

// The charger is named in the body, not in the address that was called, so a missing one is a
// request the server cannot carry out (422), not a missing resource (404).
function unknownCharger(): DomainError {
  return new DomainError('UNKNOWN_CHARGER', 'The charger does not exist');
}

function toDto(record: ReservationRecord, plan: ReservationDto['plan'] = null): ReservationDto {
  return {
    id: record.id,
    chargerId: record.chargerId,
    charger: record.charger,
    start: record.startsAt.toISOString(),
    end: record.endsAt.toISOString(),
    hours: (record.endsAt.getTime() - record.startsAt.getTime()) / HOUR_MS,
    planId: record.planId,
    plan,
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
