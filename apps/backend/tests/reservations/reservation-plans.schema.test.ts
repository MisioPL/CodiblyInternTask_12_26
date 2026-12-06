import { describe, expect, it } from 'vitest';
import { createReservationPlanBodySchema } from '../../src/modules/reservations/reservations.schema.js';

const CHARGER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const part = (start = '2026-12-10T10:00:00Z', hours = 2, chargerId = CHARGER) => ({
  chargerId,
  start,
  hours,
});
const parse = (body: unknown) => createReservationPlanBodySchema.safeParse(body);

describe('createReservationPlanBodySchema', () => {
  it('accepts two or three parts and reads their starts as dates', () => {
    const two = parse({ parts: [part(), part('2026-12-10T14:00:00Z')] });

    expect(two.success).toBe(true);
    expect(two.data?.parts[0]?.start).toEqual(new Date('2026-12-10T10:00:00Z'));
    expect(parse({ parts: [part(), part(), part()] }).success).toBe(true);
  });

  it('needs at least two parts, since one part is an ordinary reservation', () => {
    expect(parse({ parts: [part()] }).success).toBe(false);
    expect(parse({ parts: [] }).success).toBe(false);
  });

  it('accepts no more than three parts', () => {
    expect(parse({ parts: [part(), part(), part(), part()] }).success).toBe(false);
  });

  it('needs the parts', () => {
    expect(parse({}).success).toBe(false);
    expect(parse({ parts: 'x' }).success).toBe(false);
    expect(parse(undefined).success).toBe(false);
  });

  it('checks every part like a single reservation', () => {
    expect(parse({ parts: [part(), part('2026-12-10T14:15:00Z')] }).success).toBe(false);
    expect(parse({ parts: [part(), part('2026-12-10T14:00:00Z', 0)] }).success).toBe(false);
    expect(parse({ parts: [part(), part('2026-12-10T14:00:00Z', 7)] }).success).toBe(false);
    expect(parse({ parts: [part(), part('2026-12-10T14:00:00Z', 1.5)] }).success).toBe(false);
    expect(parse({ parts: [part(), part('tomorrow')] }).success).toBe(false);
    expect(parse({ parts: [part(), part('2026-12-10T14:00:00Z', 2, 'not-a-uuid')] }).success).toBe(false);
  });

  it('names the part that is wrong', () => {
    const result = parse({ parts: [part(), part('2026-12-10T14:00:00Z', 9)] });

    expect(result.error?.issues[0]?.path).toEqual(['parts', 1, 'hours']);
  });

  it('allows a part on the half hour, like a single reservation', () => {
    expect(parse({ parts: [part('2026-12-10T10:30:00Z'), part('2026-12-10T14:00:00Z')] }).success).toBe(true);
  });
});
