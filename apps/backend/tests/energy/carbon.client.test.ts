import { describe, expect, it, vi } from 'vitest';
import { CarbonClient } from '../../src/modules/energy/carbon.client.js';
import { IntegrationError } from '../../src/shared/errors/IntegrationError.js';
import { apiSlot } from '../helpers/slots.js';

describe('CarbonClient', () => {
  it('requests the generation endpoint with API formatted times', async () => {
    const get = vi.fn().mockResolvedValue({ data: { data: [] } });
    const client = new CarbonClient('https://example.test', { get }, 0);

    await client.fetchGeneration(new Date('2026-12-03T00:00:00Z'), new Date('2026-12-06T00:00:00Z'));

    expect(get).toHaveBeenCalledWith('/generation/2026-12-03T00:00Z/2026-12-06T00:00Z');
  });

  it('returns mapped slots', async () => {
    const get = vi.fn().mockResolvedValue({
      data: { data: [apiSlot('2026-12-03T00:00Z', '2026-12-03T00:30Z', { wind: 5 })] },
    });
    const client = new CarbonClient('https://example.test', { get }, 0);

    const slots = await client.fetchGeneration(new Date(), new Date());

    expect(slots).toHaveLength(1);
    expect(slots[0]!.fuels.wind).toBe(5);
  });

  it('wraps network failures in IntegrationError and keeps the cause', async () => {
    const failure = new Error('connect ECONNREFUSED');
    const client = new CarbonClient('https://example.test', {
      get: vi.fn().mockRejectedValue(failure),
    }, 0);

    const error = await client.fetchGeneration(new Date(), new Date()).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(IntegrationError);
    expect((error as IntegrationError).cause).toBe(failure);
  });

  it('throws IntegrationError when the payload is invalid', async () => {
    const client = new CarbonClient('https://example.test', {
      get: vi.fn().mockResolvedValue({ data: { unexpected: true } }),
    }, 0);

    await expect(client.fetchGeneration(new Date(), new Date())).rejects.toBeInstanceOf(
      IntegrationError,
    );
  });

  describe('a failed request', () => {
    const slot = apiSlot('2026-12-03T00:00Z', '2026-12-03T00:30Z', { wind: 5 });

    it('is tried once more, and the second answer is used', async () => {
      const get = vi
        .fn()
        .mockRejectedValueOnce(new Error('socket hang up'))
        .mockResolvedValueOnce({ data: { data: [slot] } });
      const client = new CarbonClient('https://example.test', { get }, 0);

      const slots = await client.fetchGeneration(new Date(), new Date());

      expect(slots).toHaveLength(1);
      expect(get).toHaveBeenCalledTimes(2);
    });

    it('is given up after the second failure', async () => {
      const get = vi.fn().mockRejectedValue(new Error('down'));
      const client = new CarbonClient('https://example.test', { get }, 0);

      await expect(client.fetchGeneration(new Date(), new Date())).rejects.toBeInstanceOf(
        IntegrationError,
      );
      expect(get).toHaveBeenCalledTimes(2);
    });

    const refusedWith = (status: number) =>
      Object.assign(new Error(`status ${status}`), { isAxiosError: true, response: { status } });

    it('is not repeated when the provider refuses it as wrong', async () => {
      const get = vi.fn().mockRejectedValue(refusedWith(404));
      const client = new CarbonClient('https://example.test', { get }, 0);

      await expect(client.fetchGeneration(new Date(), new Date())).rejects.toBeInstanceOf(
        IntegrationError,
      );
      expect(get).toHaveBeenCalledTimes(1);
    });

    it('is tried again when the provider itself fails', async () => {
      const get = vi
        .fn()
        .mockRejectedValueOnce(refusedWith(503))
        .mockResolvedValueOnce({ data: { data: [slot] } });
      const client = new CarbonClient('https://example.test', { get }, 0);

      expect(await client.fetchGeneration(new Date(), new Date())).toHaveLength(1);
      expect(get).toHaveBeenCalledTimes(2);
    });

    it('is not repeated when the answer came but is damaged', async () => {
      const get = vi.fn().mockResolvedValue({ data: { unexpected: true } });
      const client = new CarbonClient('https://example.test', { get }, 0);

      await expect(client.fetchGeneration(new Date(), new Date())).rejects.toBeInstanceOf(
        IntegrationError,
      );
      expect(get).toHaveBeenCalledTimes(1);
    });
  });
});
