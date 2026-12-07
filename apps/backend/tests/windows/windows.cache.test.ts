import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computeDataVersion } from '../../src/modules/energy/energy.dataVersion.js';
import type { Forecast } from '../../src/modules/energy/energy.service.js';
import * as helpers from '../../src/modules/windows/windows.helpers.js';
import { WindowsService } from '../../src/modules/windows/windows.service.js';
import type { UkDate } from '../../src/shared/time.js';
import { makeSlots } from '../helpers/slots.js';

vi.mock('../../src/modules/windows/windows.helpers.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/modules/windows/windows.helpers.js')>();
  return { ...actual, findBestWindow: vi.fn(actual.findBestWindow) };
});

const DATES = ['2026-12-03', '2026-12-04', '2026-12-05'] as UkDate[];
const ALL = ['biomass', 'nuclear', 'hydro', 'wind', 'solar'] as const;

function forecastWith(wind: number): Forecast {
  const slots = makeSlots('2026-12-03T00:00:00Z', 144, (index) => ({
    wind: index >= 60 && index < 64 ? wind : 20,
  }));
  return {
    dates: DATES,
    slots,
    dataVersion: computeDataVersion(DATES, slots),
    validUntil: new Date('2026-12-03T10:31:00Z'),
  };
}

function setup(initial = forecastWith(80), now = () => new Date('2026-12-03T10:00:00Z')) {
  let current = initial;
  const getForecast = vi.fn(async () => current);
  const service = new WindowsService({ getForecast }, now);
  return {
    service,
    getForecast,
    setForecast: (next: Forecast) => {
      current = next;
    },
  };
}

const searches = () => vi.mocked(helpers.findBestWindow).mock.calls.length;

beforeEach(() => {
  vi.mocked(helpers.findBestWindow).mockClear();
});

describe('WindowsService cache', () => {
  it('precomputes every length for all sources when a new data version appears', async () => {
    const { service } = setup();

    await service.findBestWindow(3, [...ALL]);

    expect(searches()).toBe(6);
  });

  it('serves other lengths of the default sources without searching again', async () => {
    const { service } = setup();
    await service.findBestWindow(3, [...ALL]);

    for (const hours of [1, 2, 4, 5, 6]) await service.findBestWindow(hours, [...ALL]);

    expect(searches()).toBe(6);
  });

  it('computes a custom source set on first use and then remembers it', async () => {
    const { service } = setup();
    await service.findBestWindow(3, [...ALL]);

    await service.findBestWindow(3, ['wind']);
    await service.findBestWindow(3, ['wind']);

    expect(searches()).toBe(7);
  });

  it('keeps results for different sources and lengths apart', async () => {
    const { service } = setup();

    const wind = await service.findBestWindow(2, ['wind']);
    const solar = await service.findBestWindow(2, ['solar']);
    const longer = await service.findBestWindow(4, ['wind']);

    expect(wind.cleanShare).toBe(80);
    expect(solar.cleanShare).toBe(0);
    expect(longer.hours).toBe(4);
    expect(wind.sources).toEqual(['wind']);
  });

  it('reuses the stored context for the same version', async () => {
    const { service } = setup();

    const first = await service.findBestWindow(2, [...ALL]);
    const second = await service.findBestWindow(2, [...ALL]);

    expect(second.context).toBe(first.context);
  });

  it('recomputes everything when the data version changes', async () => {
    const { service, setForecast } = setup(forecastWith(80));
    const before = await service.findBestWindow(2, [...ALL]);

    setForecast(forecastWith(95));
    const after = await service.findBestWindow(2, [...ALL]);

    expect(searches()).toBe(12);
    expect(after.cleanShare).toBe(95);
    expect(before.cleanShare).toBe(80);
  });

  it('searches again when the start of the search moves, with the comparison starting there', async () => {
    let current = new Date('2026-12-03T10:00:00Z');
    const { service } = setup(forecastWith(80), () => current);

    const early = await service.findBestWindow(1, [...ALL]);
    current = new Date('2026-12-03T14:00:00Z');
    const late = await service.findBestWindow(1, [...ALL]);

    expect(early.comparison.fromNow?.start).toBe('2026-12-03T10:00:00.000Z');
    expect(late.comparison.fromNow?.start).toBe('2026-12-03T14:00:00.000Z');
    // 6 lengths for each of the two starts.
    expect(searches()).toBe(12);
  });

  it('shares the results of all requests that have the same start of the search', async () => {
    let current = new Date('2026-12-03T10:01:00Z');
    const { service } = setup(forecastWith(80), () => current);

    const first = await service.findBestWindow(1, [...ALL]);
    current = new Date('2026-12-03T10:29:59Z');
    const second = await service.findBestWindow(1, [...ALL]);

    // Both begin at 10:30, the next half hour.
    expect(first.comparison.fromNow?.start).toBe('2026-12-03T10:30:00.000Z');
    expect(second).toEqual(first);
    expect(searches()).toBe(6);
  });

  it('remembers that there is not enough data and keeps reporting it', async () => {
    // 00:00-09:30: all before the start of the search (now is 10:00).
    const slots = makeSlots('2026-12-03T00:00:00Z', 20, () => ({ wind: 50 }));
    const { service } = setup({
      dates: DATES,
      slots,
      dataVersion: computeDataVersion(DATES, slots),
      validUntil: new Date('2026-12-03T10:31:00Z'),
    });

    await expect(service.findBestWindow(2, [...ALL])).rejects.toMatchObject({
      code: 'NOT_ENOUGH_DATA',
    });
    const searchesAfterFirst = searches();
    await expect(service.findBestWindow(2, [...ALL])).rejects.toMatchObject({
      code: 'NOT_ENOUGH_DATA',
    });

    expect(searches()).toBe(searchesAfterFirst);
  });

  it('does not touch the cache when the forecast cannot be loaded', async () => {
    const getForecast = vi.fn().mockRejectedValue(new Error('down'));
    const service = new WindowsService({ getForecast });

    await expect(service.findBestWindow(2, [...ALL])).rejects.toThrow('down');
    expect(searches()).toBe(0);
  });
});
