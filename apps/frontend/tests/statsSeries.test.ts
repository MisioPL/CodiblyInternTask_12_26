import { describe, expect, it } from 'vitest';
import { buildSeries, hasCleanSource, usableMeasures } from '../src/lib/statsSeries';
import { cleanKey, toStatsRows } from '../src/lib/stats';
import { makeIntervals } from './fixtures';

describe('usableMeasures', () => {
  it('keeps what was chosen when a clean source is among the sources', () => {
    expect(usableMeasures(['mix', 'clean'], ['wind', 'gas'])).toEqual(['mix', 'clean']);
    expect(usableMeasures(['clean'], ['wind'])).toEqual(['clean']);
  });

  it('drops the share in the clean energy when no source is clean, and falls back to the mix', () => {
    expect(usableMeasures(['mix', 'clean'], ['gas', 'coal'])).toEqual(['mix']);
    expect(usableMeasures(['clean'], ['gas'])).toEqual(['mix']);
  });
});

describe('hasCleanSource', () => {
  it('is true when at least one source is clean', () => {
    expect(hasCleanSource(['gas', 'wind'])).toBe(true);
    expect(hasCleanSource(['gas', 'coal', 'imports'])).toBe(false);
  });
});

describe('buildSeries', () => {
  const keys = (fuels: Parameters<typeof buildSeries>[0], measures: Parameters<typeof buildSeries>[1]) =>
    buildSeries(fuels, measures).map((line) => line.key);

  it('has one line per source for the share in the mix, and no total for one source', () => {
    expect(keys(['wind'], ['mix'])).toEqual(['wind']);
  });

  it('adds the total ("Razem") when there are several sources', () => {
    expect(keys(['wind', 'gas'], ['mix'])).toEqual(['wind', 'gas', 'total']);
  });

  it('draws the share in the clean energy only for clean sources, and a total of it', () => {
    expect(keys(['wind', 'gas'], ['mix', 'clean'])).toEqual(['wind', 'windClean', 'gas', 'total', 'clean']);
    expect(keys(['wind', 'solar'], ['clean'])).toEqual(['windClean', 'solarClean', 'clean']);
  });

  it('marks which lines are totals and which share they show', () => {
    const lines = buildSeries(['wind', 'solar'], ['mix', 'clean']);

    expect(lines.filter((line) => line.total).map((line) => [line.key, line.measure])).toEqual([
      ['total', 'mix'],
      ['clean', 'clean'],
    ]);
    expect(lines.find((line) => line.key === 'wind')!.color).not.toBe('currentColor');
  });
});

describe('the values of the lines in a row', () => {
  it('carries the share of a clean source in the clean energy under its own key', () => {
    const [row] = toStatsRows(makeIntervals().intervals, ['wind']);

    expect(row![cleanKey('wind')]).toBe(100);
    expect(row!.wind).toBe(10);
  });
});
