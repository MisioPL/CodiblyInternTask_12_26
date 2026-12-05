import { describe, expect, it, vi } from 'vitest';
import { ChargersService } from '../../src/modules/chargers/chargers.service.js';
import type { ChargerDto } from '../../src/modules/chargers/chargers.types.js';

const charger = (code: string): ChargerDto => ({
  id: `id-${code}`,
  code,
  name: 'Ładowarka',
  city: 'Kraków',
  location: 'Kraków',
});

describe('ChargersService', () => {
  it('returns what the repository finds, in the same order', async () => {
    const chargers = [charger('KRK-01'), charger('WAW-01')];
    const findAll = vi.fn().mockResolvedValue(chargers);

    const result = await new ChargersService({ findAll }).list();

    expect(result).toEqual(chargers);
    expect(findAll).toHaveBeenCalledTimes(1);
  });

  it('returns an empty list when there are no chargers', async () => {
    const result = await new ChargersService({ findAll: async () => [] }).list();

    expect(result).toEqual([]);
  });

  it('passes repository failures on to the caller', async () => {
    const service = new ChargersService({ findAll: vi.fn().mockRejectedValue(new Error('db down')) });

    await expect(service.list()).rejects.toThrow('db down');
  });
});
