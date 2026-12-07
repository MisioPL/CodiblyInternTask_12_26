import { describe, expect, it, vi } from 'vitest';
import { EnergyService } from '../../src/modules/energy/energy.service.js';
import { IntegrationError } from '../../src/shared/errors/IntegrationError.js';
import { makeSlot } from '../helpers/slots.js';

describe('EnergyService', () => {
  it('requests three UK days starting today (winter)', async () => {
    const fetchGeneration = vi.fn().mockResolvedValue([]);
    const service = new EnergyService({ fetchGeneration }, () => new Date('2026-12-03T10:00:00Z'));

    const { days } = await service.getMix();

    expect(days.map((day) => day.date)).toEqual(['2026-12-03', '2026-12-04', '2026-12-05']);
    expect(fetchGeneration).toHaveBeenCalledWith(
      new Date('2026-12-03T00:00:00Z'),
      new Date('2026-12-06T00:00:00Z'),
    );
  });

  it('uses the UK date for "today" when UTC is still the previous day (summer)', async () => {
    const fetchGeneration = vi.fn().mockResolvedValue([]);
    const service = new EnergyService({ fetchGeneration }, () => new Date('2026-06-30T23:30:00Z'));

    const { days } = await service.getMix();

    expect(days[0]!.date).toBe('2026-07-01');
    expect(fetchGeneration).toHaveBeenCalledWith(
      new Date('2026-06-30T23:00:00Z'),
      new Date('2026-07-03T23:00:00Z'),
    );
  });

  it('builds the mix from the fetched slots', async () => {
    const fetchGeneration = vi.fn().mockResolvedValue([makeSlot('2026-12-03T00:00:00Z', { wind: 40 })]);
    const service = new EnergyService({ fetchGeneration }, () => new Date('2026-12-03T10:00:00Z'));

    const { days, cleanestDate } = await service.getMix();

    expect(days[0]!.cleanShare).toBe(40);
    expect(days[0]!.complete).toBe(false);
    expect(cleanestDate).toBe('2026-12-03');
  });

  it('propagates integration errors', async () => {
    const service = new EnergyService({
      fetchGeneration: vi.fn().mockRejectedValue(new IntegrationError('down')),
    });

    await expect(service.getMix()).rejects.toBeInstanceOf(IntegrationError);
  });
});

describe('EnergyService.getIntervals', () => {
  it('requests the same three UK days as the mix', async () => {
    const fetchGeneration = vi.fn().mockResolvedValue([]);
    const service = new EnergyService({ fetchGeneration }, () => new Date('2026-12-03T10:00:00Z'));

    const { dates } = await service.getIntervals();

    expect(dates).toEqual(['2026-12-03', '2026-12-04', '2026-12-05']);
    expect(fetchGeneration).toHaveBeenCalledWith(
      new Date('2026-12-03T00:00:00Z'),
      new Date('2026-12-06T00:00:00Z'),
    );
  });

  it('turns the fetched slots into intervals', async () => {
    const fetchGeneration = vi.fn().mockResolvedValue([makeSlot('2026-12-03T00:00:00Z', { wind: 40 })]);
    const service = new EnergyService({ fetchGeneration }, () => new Date('2026-12-03T10:00:00Z'));

    const { intervals } = await service.getIntervals();

    expect(intervals).toHaveLength(1);
    expect(intervals[0]!.cleanShare).toBe(40);
  });

  it('propagates integration errors', async () => {
    const service = new EnergyService({
      fetchGeneration: vi.fn().mockRejectedValue(new IntegrationError('down')),
    });

    await expect(service.getIntervals()).rejects.toBeInstanceOf(IntegrationError);
  });
});

describe('EnergyService when the provider fails', () => {
  const slots = [makeSlot('2026-12-03T00:00:00Z', { wind: 40 })];

  function setup(failWith: unknown = new IntegrationError('down')) {
    let time = new Date('2026-12-03T10:00:00Z');
    const fetchGeneration = vi.fn().mockResolvedValueOnce(slots).mockRejectedValue(failWith);
    const service = new EnergyService({ fetchGeneration }, () => time);
    return { service, setTime: (value: string) => (time = new Date(value)) };
  }

  it('serves the forecast loaded earlier while it still covers today', async () => {
    const { service, setTime } = setup();
    const loaded = await service.getForecast();

    setTime('2026-12-04T09:00:00Z');
    const served = await service.getForecast();

    expect(served.slots).toEqual(slots);
    expect(served.dataVersion).toBe(loaded.dataVersion);
  });

  it('asks the provider again in a minute, not at the next half hour', async () => {
    const { service, setTime } = setup();
    await service.getForecast();

    setTime('2026-12-03T10:20:00Z');
    const served = await service.getForecast();

    expect(served.validUntil).toEqual(new Date('2026-12-03T10:21:00Z'));
  });

  it('gives the error once the earlier forecast no longer covers today', async () => {
    const { service, setTime } = setup();
    await service.getForecast();

    setTime('2026-12-06T00:30:00Z');

    await expect(service.getForecast()).rejects.toBeInstanceOf(IntegrationError);
  });

  it('serves the earlier forecast, not an empty answer, and asks again in a minute', async () => {
    let time = new Date('2026-12-03T10:00:00Z');
    const fetchGeneration = vi
      .fn()
      .mockResolvedValueOnce(slots)
      .mockResolvedValueOnce([])
      .mockRejectedValue(new IntegrationError('down'));
    const service = new EnergyService({ fetchGeneration }, () => time);
    await service.getForecast();
    time = new Date('2026-12-03T10:40:00Z');
    const afterEmpty = await service.getForecast();

    expect(afterEmpty.slots).toEqual(slots);
    expect(afterEmpty.validUntil).toEqual(new Date('2026-12-03T10:41:00Z'));

    time = new Date('2026-12-03T11:10:00Z');
    const served = await service.getForecast();

    expect(served.slots).toEqual(slots);
  });

  it('keeps an empty answer for a minute only, when there is nothing earlier', async () => {
    const service = new EnergyService(
      { fetchGeneration: vi.fn().mockResolvedValue([]) },
      () => new Date('2026-12-03T10:10:00Z'),
    );

    const served = await service.getForecast();

    expect(served.slots).toEqual([]);
    expect(served.validUntil).toEqual(new Date('2026-12-03T10:11:00Z'));
  });

  it('does not serve an earlier forecast that no longer covers today in place of an empty answer', async () => {
    let time = new Date('2026-12-03T10:00:00Z');
    const fetchGeneration = vi.fn().mockResolvedValueOnce(slots).mockResolvedValue([]);
    const service = new EnergyService({ fetchGeneration }, () => time);
    await service.getForecast();

    time = new Date('2026-12-06T00:30:00Z');

    expect((await service.getForecast()).slots).toEqual([]);
  });

  it('gives the error when there was nothing loaded before', async () => {
    const service = new EnergyService({
      fetchGeneration: vi.fn().mockRejectedValue(new IntegrationError('down')),
    });

    await expect(service.getForecast()).rejects.toBeInstanceOf(IntegrationError);
  });

  it('does not hide a failure that is not the provider', async () => {
    const { service } = setup(new TypeError('a bug'));
    await service.getForecast();

    await expect(service.getForecast()).rejects.toBeInstanceOf(TypeError);
  });
});
