import { describe, expect, it, vi } from 'vitest';
import { CarbonClient } from '../../src/modules/energy/carbon.client.js';
import { IntegrationError } from '../../src/shared/errors/IntegrationError.js';
import { apiSlot } from '../helpers/slots.js';

describe('CarbonClient', () => {
  it('requests the generation endpoint with API formatted times', async () => {
    const get = vi.fn().mockResolvedValue({ data: { data: [] } });
    const client = new CarbonClient('https://example.test', { get });

    await client.fetchGeneration(new Date('2026-12-03T00:00:00Z'), new Date('2026-12-06T00:00:00Z'));

    expect(get).toHaveBeenCalledWith('/generation/2026-12-03T00:00Z/2026-12-06T00:00Z');
  });

  it('returns mapped slots', async () => {
    const get = vi.fn().mockResolvedValue({
      data: { data: [apiSlot('2026-12-03T00:00Z', '2026-12-03T00:30Z', { wind: 5 })] },
    });
    const client = new CarbonClient('https://example.test', { get });

    const slots = await client.fetchGeneration(new Date(), new Date());

    expect(slots).toHaveLength(1);
    expect(slots[0]!.fuels.wind).toBe(5);
  });

  it('wraps network failures in IntegrationError and keeps the cause', async () => {
    const failure = new Error('connect ECONNREFUSED');
    const client = new CarbonClient('https://example.test', {
      get: vi.fn().mockRejectedValue(failure),
    });

    const error = await client.fetchGeneration(new Date(), new Date()).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(IntegrationError);
    expect((error as IntegrationError).cause).toBe(failure);
  });

  it('throws IntegrationError when the payload is invalid', async () => {
    const client = new CarbonClient('https://example.test', {
      get: vi.fn().mockResolvedValue({ data: { unexpected: true } }),
    });

    await expect(client.fetchGeneration(new Date(), new Date())).rejects.toBeInstanceOf(
      IntegrationError,
    );
  });
});
