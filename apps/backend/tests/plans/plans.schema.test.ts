import { describe, expect, it } from 'vitest';
import { chargingPlanQuerySchema } from '../../src/modules/plans/plans.schema.js';
import { chargingWindowQuerySchema } from '../../src/modules/windows/windows.schema.js';

const parse = (query: Record<string, string>) => chargingPlanQuerySchema.safeParse(query);

describe('chargingPlanQuerySchema', () => {
  it('uses all clean sources and three parts by default', () => {
    const result = parse({ hours: '4' });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      hours: 4,
      sources: ['biomass', 'nuclear', 'hydro', 'wind', 'solar'],
      readyBy: undefined,
      maxParts: 3,
    });
  });

  it('reads the time the charging has to be ready by as a date', () => {
    const result = parse({ hours: '2', readyBy: '2026-12-05T07:30:00+01:00' });

    expect(result.data?.readyBy).toEqual(new Date('2026-12-05T06:30:00Z'));
  });

  it('keeps the sources in the usual order', () => {
    expect(parse({ hours: '2', sources: 'solar, wind' }).data?.sources).toEqual(['wind', 'solar']);
  });

  it.each(['0', '7', '2.5', 'abc', ''])('rejects the number of hours %j', (hours) => {
    expect(parse({ hours }).success).toBe(false);
  });

  it('requires the hours', () => {
    expect(chargingPlanQuerySchema.safeParse({}).success).toBe(false);
  });

  it.each(['0', '4', '1.5', 'x'])('rejects maxParts %j', (maxParts) => {
    expect(parse({ hours: '3', maxParts }).success).toBe(false);
  });

  it.each(['1', '2', '3'])('accepts maxParts %s', (maxParts) => {
    expect(parse({ hours: '3', maxParts }).data?.maxParts).toBe(Number(maxParts));
  });

  it.each(['tomorrow', '2026-12-05', '2026-12-05T07:30:00', '2026-13-05T07:30:00Z'])(
    'rejects readyBy %j',
    (readyBy) => {
      expect(parse({ hours: '3', readyBy }).success).toBe(false);
    },
  );

  it('rejects an unknown or empty list of sources', () => {
    expect(parse({ hours: '3', sources: 'coal' }).success).toBe(false);
    expect(parse({ hours: '3', sources: '' }).success).toBe(false);
  });

  // The two endpoints must read "how long" and "which sources" the same way: a plan is built on
  // the window rules, not on a copy of them.
  it.each([
    { hours: '3' },
    { hours: '6', sources: 'solar,wind' },
    { hours: '2', sources: ' wind , hydro ' },
    { hours: '0' },
    { hours: '7' },
    { hours: '2.5' },
    { hours: '3', sources: 'coal' },
    { hours: '3', sources: '' },
    {},
  ])('reads hours and sources like the window endpoint does for %j', (query) => {
    const window = chargingWindowQuerySchema.safeParse(query);
    const plan = chargingPlanQuerySchema.safeParse(query);

    expect(plan.success).toBe(window.success);
    if (window.success && plan.success) {
      expect(plan.data.hours).toBe(window.data.hours);
      expect(plan.data.sources).toEqual(window.data.sources);
    }
  });
});
