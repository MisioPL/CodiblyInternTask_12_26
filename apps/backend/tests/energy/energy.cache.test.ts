import { describe, expect, it, vi } from 'vitest';
import { computeDataVersion } from '../../src/modules/energy/energy.dataVersion.js';
import { nextRefreshAt } from '../../src/modules/energy/energy.helpers.js';
import { EnergyService, type Forecast } from '../../src/modules/energy/energy.service.js';
import { MemoryCacheStore } from '../../src/shared/cache/CacheStore.js';
import { SingleFlightCache } from '../../src/shared/cache/SingleFlightCache.js';
import { IntegrationError } from '../../src/shared/errors/IntegrationError.js';
import type { UkDate } from '../../src/shared/time.js';
import { makeSlots } from '../helpers/slots.js';

const DATES = ['2026-12-03', '2026-12-04', '2026-12-05'] as UkDate[];

describe('computeDataVersion', () => {
  const slots = () => makeSlots('2026-12-03T00:00:00Z', 4, (index) => ({ wind: index * 10 }));

  it('is stable for equal data', () => {
    expect(computeDataVersion(DATES, slots())).toBe(computeDataVersion(DATES, slots()));
  });

  it('changes when a value changes', () => {
    const changed = slots();
    changed[2]!.fuels.wind += 0.1;

    expect(computeDataVersion(DATES, changed)).not.toBe(computeDataVersion(DATES, slots()));
  });

  it('changes when the slot times change', () => {
    const shifted = makeSlots('2026-12-03T00:30:00Z', 4, (index) => ({ wind: index * 10 }));

    expect(computeDataVersion(DATES, shifted)).not.toBe(computeDataVersion(DATES, slots()));
  });

  it('changes when a slot is missing', () => {
    expect(computeDataVersion(DATES, slots().slice(1))).not.toBe(computeDataVersion(DATES, slots()));
  });

  it('changes with the dates even for the same slots', () => {
    const nextDay = ['2026-12-04', '2026-12-05', '2026-12-06'] as UkDate[];

    expect(computeDataVersion(nextDay, slots())).not.toBe(computeDataVersion(DATES, slots()));
  });

  it('has a short hex form and works for no slots', () => {
    expect(computeDataVersion(DATES, [])).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('nextRefreshAt', () => {
  const at = (iso: string) => nextRefreshAt(new Date(iso)).toISOString();

  it('waits for the next half hour plus a minute', () => {
    expect(at('2026-12-03T10:10:00Z')).toBe('2026-12-03T10:31:00.000Z');
    expect(at('2026-12-03T10:29:59Z')).toBe('2026-12-03T10:31:00.000Z');
    expect(at('2026-12-03T10:45:00Z')).toBe('2026-12-03T11:01:00.000Z');
  });

  it('moves to the following boundary exactly on a boundary', () => {
    expect(at('2026-12-03T10:00:00Z')).toBe('2026-12-03T10:31:00.000Z');
    expect(at('2026-12-03T10:30:00Z')).toBe('2026-12-03T11:01:00.000Z');
  });

  it('crosses midnight', () => {
    expect(at('2026-12-03T23:45:00Z')).toBe('2026-12-04T00:01:00.000Z');
  });
});

describe('EnergyService with a cache', () => {
  function setup(initial = '2026-12-03T10:00:00Z') {
    let current = new Date(initial).getTime();
    const now = () => new Date(current);
    const fetchGeneration = vi.fn().mockResolvedValue(makeSlots('2026-12-03T00:00:00Z', 144));
    const cache = new SingleFlightCache<Forecast>(new MemoryCacheStore(now));
    const service = new EnergyService({ fetchGeneration }, now, cache);
    return {
      service,
      fetchGeneration,
      advance: (ms: number) => {
        current += ms;
      },
    };
  }

  it('calls the provider once for repeated and mixed requests', async () => {
    const { service, fetchGeneration } = setup();

    await service.getMix();
    await service.getIntervals();
    await service.getForecast();

    expect(fetchGeneration).toHaveBeenCalledTimes(1);
  });

  it('calls the provider once for concurrent requests', async () => {
    const { service, fetchGeneration } = setup();

    await Promise.all([service.getMix(), service.getMix(), service.getIntervals()]);

    expect(fetchGeneration).toHaveBeenCalledTimes(1);
  });

  it('refreshes after the next half hour boundary', async () => {
    const { service, fetchGeneration, advance } = setup();
    await service.getForecast();

    advance(30 * 60_000);
    await service.getForecast();
    expect(fetchGeneration).toHaveBeenCalledTimes(1);

    advance(61_000);
    await service.getForecast();
    expect(fetchGeneration).toHaveBeenCalledTimes(2);
  });

  it('does not cache upstream failures', async () => {
    const { service, fetchGeneration } = setup();
    fetchGeneration.mockRejectedValueOnce(new IntegrationError('down'));

    await expect(service.getForecast()).rejects.toBeInstanceOf(IntegrationError);
    await expect(service.getForecast()).resolves.toBeDefined();
    expect(fetchGeneration).toHaveBeenCalledTimes(2);
  });

  it('keeps the data version while cached and changes it with the data', async () => {
    const { service, fetchGeneration, advance } = setup();
    const first = await service.getForecast();
    expect((await service.getForecast()).dataVersion).toBe(first.dataVersion);

    fetchGeneration.mockResolvedValue(makeSlots('2026-12-03T00:00:00Z', 144, () => ({ wind: 50 })));
    advance(31 * 60_000 + 1000);

    expect((await service.getForecast()).dataVersion).not.toBe(first.dataVersion);
  });

  it('reports validUntil and the seconds left for clients', async () => {
    const { service, advance } = setup('2026-12-03T10:10:00Z');
    const forecast = await service.getForecast();

    expect(forecast.validUntil.toISOString()).toBe('2026-12-03T10:31:00.000Z');
    expect(service.maxAgeSeconds(forecast)).toBe(21 * 60);

    advance(25 * 60_000);
    expect(service.maxAgeSeconds(forecast)).toBe(0);
  });
});
