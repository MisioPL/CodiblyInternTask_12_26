import { randomUUID } from 'node:crypto';
import type { ChargersRepository } from '../../src/modules/chargers/chargers.repository.js';
import type { ReservationsRepository } from '../../src/modules/reservations/reservations.repository.js';
import { DomainError } from '../../src/shared/errors/DomainError.js';
import type {
  ActiveQuota,
  ChargerSummary,
  NewReservation,
  PlanPart,
  ReservationRecord,
} from '../../src/modules/reservations/reservations.types.js';

export const USER_A = '11111111-1111-4111-8111-111111111111';
export const USER_B = '22222222-2222-4222-8222-222222222222';
export const CHARGER_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const CHARGER_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const UNKNOWN_CHARGER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const CHARGERS: Record<string, ChargerSummary> = {
  [CHARGER_1]: { code: 'LON-01', name: 'Charger 1', location: 'London' },
  [CHARGER_2]: { code: 'LON-02', name: 'Charger 2', location: 'London' },
};

// The chargers the in-memory reservations know about, as the chargers repository returns them.
export const MEMORY_CHARGERS: ChargersRepository = {
  findAll: async () => Object.entries(CHARGERS).map(([id, summary]) => ({ id, city: 'London', ...summary })),
};

// Error shaped like the one Prisma raises for a failed Postgres constraint.
const databaseError = (originalCode: string) =>
  Object.assign(new Error('database error'), {
    code: 'P2039',
    meta: { driverAdapterError: { cause: { originalCode } } },
  });

// Behaves like the real table: overlapping slots of one charger and unknown chargers are
// rejected with the same errors the database produces.
export class InMemoryReservations implements ReservationsRepository {
  readonly rows: ReservationRecord[] = [];

  private assertQuota(userId: string, adding: number, quota: ActiveQuota | undefined): void {
    if (!quota) return;
    const active = this.rows.filter((row) => row.userId === userId && row.endsAt > quota.now).length;
    if (active + adding > quota.maxActive) {
      throw new DomainError('TOO_MANY_RESERVATIONS', 'too many', { max: quota.maxActive });
    }
  }

  async create(reservation: NewReservation, quota?: ActiveQuota): Promise<ReservationRecord> {
    this.assertQuota(reservation.userId, 1, quota);
    const charger = CHARGERS[reservation.chargerId];
    if (!charger) throw databaseError('23503');

    const overlaps = this.rows.some(
      (row) =>
        row.chargerId === reservation.chargerId &&
        row.startsAt < reservation.endsAt &&
        row.endsAt > reservation.startsAt,
    );
    if (overlaps) throw databaseError('23P01');

    const record: ReservationRecord = {
      id: randomUUID(),
      planId: null,
      createdAt: new Date('2026-12-03T10:00:00Z'),
      charger,
      ...reservation,
    };
    this.rows.push(record);
    return record;
  }

  // All or nothing, like the transaction in the real repository.
  async createPlan(
    planId: string,
    parts: NewReservation[],
    quota?: ActiveQuota,
  ): Promise<ReservationRecord[]> {
    const first = parts[0];
    if (first) this.assertQuota(first.userId, parts.length, quota);
    const before = this.rows.length;
    try {
      const created: ReservationRecord[] = [];
      for (const part of parts) {
        const record = await this.create(part);
        record.planId = planId;
        created.push(record);
      }
      return created;
    } catch (error) {
      this.rows.splice(before);
      throw error;
    }
  }

  async findByUser(
    userId: string,
    { limit, offset }: { limit: number; offset: number },
  ): Promise<{ records: ReservationRecord[]; total: number }> {
    const mine = this.rows
      .filter((row) => row.userId === userId)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id));
    return { records: mine.slice(offset, offset + limit), total: mine.length };
  }

  async findPlanParts(userId: string, planIds: string[]): Promise<PlanPart[]> {
    return this.rows.flatMap((row) =>
      row.userId === userId && row.planId && planIds.includes(row.planId)
        ? [{ id: row.id, planId: row.planId, startsAt: row.startsAt }]
        : [],
    );
  }

  async findOverlapping(from: Date, to: Date): Promise<ReservationRecord[]> {
    return this.rows
      .filter((row) => row.startsAt < to && row.endsAt > from)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  }

  async findByCharger(chargerId: string, from: Date, to: Date): Promise<ReservationRecord[]> {
    return this.rows
      .filter((row) => row.chargerId === chargerId && row.startsAt < to && row.endsAt > from)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  }

  async findOwned(id: string, userId: string): Promise<ReservationRecord | null> {
    return this.rows.find((row) => row.id === id && row.userId === userId) ?? null;
  }

  // Cancelling one part of a plan cancels the whole plan (the parts that start after `startingAfter`).
  async deleteOwned(id: string, userId: string, startingAfter?: Date): Promise<boolean> {
    const found = this.rows.find((row) => row.id === id && row.userId === userId);
    if (!found) return false;
    const doomed = (
      found.planId ? this.rows.filter((row) => row.planId === found.planId && row.userId === userId) : [found]
    ).filter((row) => !startingAfter || row.startsAt > startingAfter);
    for (const row of doomed) this.rows.splice(this.rows.indexOf(row), 1);
    return true;
  }
}
