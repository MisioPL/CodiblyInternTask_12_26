import { describe, expect, it } from 'vitest';
import {
  calendarQuerySchema,
  createReservationBodySchema,
  reservationIdParamsSchema,
} from '../../src/modules/reservations/reservations.schema.js';

const CHARGER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const valid = { chargerId: CHARGER, start: '2026-12-10T10:00:00Z', hours: 2 };

const issuePaths = (input: unknown) => {
  const result = createReservationBodySchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
};

describe('createReservationBodySchema', () => {
  it('accepts a valid body and turns start into a Date', () => {
    const parsed = createReservationBodySchema.parse(valid);

    expect(parsed.start).toEqual(new Date('2026-12-10T10:00:00Z'));
    expect(parsed.hours).toBe(2);
  });

  it.each([1, 2, 3, 4, 5, 6])('accepts %i hours', (hours) => {
    expect(createReservationBodySchema.safeParse({ ...valid, hours }).success).toBe(true);
  });

  it.each([0, 7, -1, 100, 1.5, '2', null])('rejects hours = %s', (hours) => {
    expect(issuePaths({ ...valid, hours })).toEqual(['hours']);
  });

  it.each([
    ['a quarter past', '2026-12-10T10:15:00Z'],
    ['twenty to', '2026-12-10T10:40:00Z'],
    ['one second past', '2026-12-10T10:00:01Z'],
    ['half a second past', '2026-12-10T10:00:00.500Z'],
  ])('rejects a start %s the hour', (_name, start) => {
    expect(issuePaths({ ...valid, start })).toEqual(['start']);
  });

  it.each([
    ['a full hour', '2026-12-10T10:00:00Z'],
    ['a half hour', '2026-12-10T10:30:00Z'],
    ['midnight', '2026-12-10T00:00:00Z'],
    ['the last half hour of the day', '2026-12-10T23:30:00Z'],
  ])('accepts a start on %s', (_name, start) => {
    expect(createReservationBodySchema.safeParse({ ...valid, start }).success).toBe(true);
  });

  it('accepts a half hour written with an offset that is itself half an hour off', () => {
    // 10:00 in India (UTC+05:30) is 04:30 UTC, which is a half hour in absolute time.
    const parsed = createReservationBodySchema.parse({ ...valid, start: '2026-12-10T10:00:00+05:30' });

    expect(parsed.start).toEqual(new Date('2026-12-10T04:30:00Z'));
  });

  it('accepts a full hour written with an offset', () => {
    const parsed = createReservationBodySchema.parse({ ...valid, start: '2026-12-10T11:00:00+01:00' });

    expect(parsed.start).toEqual(new Date('2026-12-10T10:00:00Z'));
  });

  it('measures the half hour in absolute time, not in the written offset', () => {
    // 10:00 in Nepal (UTC+05:45) is 04:15 UTC.
    expect(issuePaths({ ...valid, start: '2026-12-10T10:00:00+05:45' })).toEqual(['start']);
  });

  it.each([
    ['a date without a time', '2026-12-10'],
    ['a time without a zone', '2026-12-10T10:00:00'],
    ['text', 'tomorrow'],
    ['a number', 1_800_000_000_000],
    ['an impossible date', '2026-13-45T10:00:00Z'],
  ])('rejects %s as start', (_name, start) => {
    expect(issuePaths({ ...valid, start })).toEqual(['start']);
  });

  it.each(['', 'not-a-uuid', '123', null])('rejects chargerId = %s', (chargerId) => {
    expect(issuePaths({ ...valid, chargerId })).toEqual(['chargerId']);
  });

  it('reports every missing field', () => {
    expect(issuePaths({}).sort()).toEqual(['chargerId', 'hours', 'start']);
  });

  it('rejects a body that is not an object', () => {
    expect(createReservationBodySchema.safeParse(undefined).success).toBe(false);
    expect(createReservationBodySchema.safeParse('x').success).toBe(false);
  });
});

describe('calendarQuerySchema', () => {
  const query = (from: string, to: string) => calendarQuerySchema.safeParse({ from, to });

  it('accepts a range and returns Dates', () => {
    const result = calendarQuerySchema.parse({
      from: '2026-12-01T00:00:00Z',
      to: '2026-12-08T00:00:00Z',
    });

    expect(result.from).toEqual(new Date('2026-12-01T00:00:00Z'));
    expect(result.to).toEqual(new Date('2026-12-08T00:00:00Z'));
  });

  it('rejects an empty or reversed range', () => {
    expect(query('2026-12-08T00:00:00Z', '2026-12-08T00:00:00Z').success).toBe(false);
    expect(query('2026-12-08T00:00:00Z', '2026-12-01T00:00:00Z').success).toBe(false);
  });

  it('allows exactly 62 days and rejects more', () => {
    expect(query('2026-12-01T00:00:00Z', '2027-02-01T00:00:00Z').success).toBe(true);
    expect(query('2026-12-01T00:00:00Z', '2027-02-02T00:00:00Z').success).toBe(false);
  });

  it('rejects missing or malformed values', () => {
    expect(calendarQuerySchema.safeParse({}).success).toBe(false);
    expect(calendarQuerySchema.safeParse({ from: '2026-12-01T00:00:00Z' }).success).toBe(false);
    expect(query('yesterday', '2026-12-08T00:00:00Z').success).toBe(false);
  });
});

describe('reservationIdParamsSchema', () => {
  it('accepts a UUID and rejects anything else', () => {
    expect(reservationIdParamsSchema.safeParse({ id: CHARGER }).success).toBe(true);
    expect(reservationIdParamsSchema.safeParse({ id: '42' }).success).toBe(false);
    expect(reservationIdParamsSchema.safeParse({ id: "1'; DROP TABLE reservations;--" }).success).toBe(
      false,
    );
  });
});
