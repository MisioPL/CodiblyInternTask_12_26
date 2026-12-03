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
    const fetchGeneration = vi
      .fn()
      .mockResolvedValue([makeSlot('2026-12-03T00:00:00Z', { wind: 40 })]);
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
    const fetchGeneration = vi
      .fn()
      .mockResolvedValue([makeSlot('2026-12-03T00:00:00Z', { wind: 40 })]);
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
