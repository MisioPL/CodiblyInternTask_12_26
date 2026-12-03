import { describe, expect, it } from 'vitest';
import { chargingWindowQuerySchema } from '../../src/modules/windows/windows.schema.js';

const parse = (query: Record<string, unknown>) => chargingWindowQuerySchema.safeParse(query);

describe('chargingWindowQuerySchema', () => {
  it('uses all clean sources when none are given', () => {
    const result = parse({ hours: '3' });

    expect(result.success && result.data).toEqual({
      hours: 3,
      sources: ['biomass', 'nuclear', 'hydro', 'wind', 'solar'],
    });
  });

  it.each(['1', '2', '3', '4', '5', '6'])('accepts %s hours', (hours) => {
    expect(parse({ hours }).success).toBe(true);
  });

  it.each([
    ['missing', undefined],
    ['zero', '0'],
    ['seven', '7'],
    ['negative', '-1'],
    ['fractional', '2.5'],
    ['not a number', 'abc'],
    ['empty', ''],
  ])('rejects hours that are %s', (_name, hours) => {
    expect(parse({ hours }).success).toBe(false);
  });

  it('parses a comma separated source list', () => {
    const result = parse({ hours: '2', sources: 'wind,solar' });

    expect(result.success && result.data.sources).toEqual(['wind', 'solar']);
  });

  it('returns sources in a canonical order without duplicates', () => {
    const result = parse({ hours: '2', sources: 'solar,wind,wind' });

    expect(result.success && result.data.sources).toEqual(['wind', 'solar']);
  });

  it('tolerates spaces around source names', () => {
    const result = parse({ hours: '2', sources: 'wind, solar' });

    expect(result.success && result.data.sources).toEqual(['wind', 'solar']);
  });

  it.each(['gas', 'coal', 'imports', 'other', 'wind,gas', 'unknown', ''])(
    'rejects sources=%j',
    (sources) => {
      expect(parse({ hours: '2', sources }).success).toBe(false);
    },
  );

  it('rejects a repeated sources parameter', () => {
    expect(parse({ hours: '2', sources: ['wind', 'solar'] }).success).toBe(false);
  });
});
