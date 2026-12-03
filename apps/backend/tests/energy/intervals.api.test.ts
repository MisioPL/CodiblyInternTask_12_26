import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IntegrationError } from '../../src/shared/errors/IntegrationError.js';
import { logger } from '../../src/shared/logger.js';
import { buildApp, type FetchGeneration } from '../helpers/app.js';
import { makeSlots } from '../helpers/slots.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/energy/intervals', () => {
  it('returns every half hour slot of the three days', async () => {
    const slots = makeSlots('2026-12-03T00:00:00Z', 144, () => ({ wind: 30, solar: 10, gas: 60 }));
    const app = buildApp(vi.fn<FetchGeneration>().mockResolvedValue(slots));

    const res = await request(app).get('/api/energy/intervals');

    expect(res.status).toBe(200);
    expect(res.body.dates).toEqual(['2026-12-03', '2026-12-04', '2026-12-05']);
    expect(res.body.intervals).toHaveLength(144);
    expect(res.body.intervals[0]).toMatchObject({
      from: '2026-12-03T00:00:00.000Z',
      to: '2026-12-03T00:30:00.000Z',
      date: '2026-12-03',
      cleanShare: 40,
    });
  });

  it('includes mix and clean energy shares per source', async () => {
    const slots = makeSlots('2026-12-03T00:00:00Z', 1, () => ({ wind: 30, solar: 10, gas: 60 }));
    const app = buildApp(vi.fn<FetchGeneration>().mockResolvedValue(slots));

    const res = await request(app).get('/api/energy/intervals');

    const fuels = res.body.intervals[0].fuels as { fuel: string; perc: number; shareOfClean?: number }[];
    expect(fuels.find((f) => f.fuel === 'wind')).toEqual({ fuel: 'wind', perc: 30, shareOfClean: 75 });
    expect(fuels.find((f) => f.fuel === 'solar')).toEqual({ fuel: 'solar', perc: 10, shareOfClean: 25 });
    expect(fuels.find((f) => f.fuel === 'gas')).toEqual({ fuel: 'gas', perc: 60 });
  });

  it('serialises a missing clean share as null, not as a number', async () => {
    const slots = makeSlots('2026-12-03T00:00:00Z', 1, () => ({ gas: 100 }));
    const app = buildApp(vi.fn<FetchGeneration>().mockResolvedValue(slots));

    const res = await request(app).get('/api/energy/intervals');

    const wind = res.body.intervals[0].fuels.find((f: { fuel: string }) => f.fuel === 'wind');
    expect(wind.shareOfClean).toBeNull();
  });

  it('returns what the API provided when slots are missing', async () => {
    const slots = makeSlots('2026-12-03T00:00:00Z', 100);
    const app = buildApp(vi.fn<FetchGeneration>().mockResolvedValue(slots));

    const res = await request(app).get('/api/energy/intervals');

    expect(res.status).toBe(200);
    expect(res.body.intervals).toHaveLength(100);
  });

  it('returns an empty list instead of failing when the API had no data', async () => {
    const app = buildApp(vi.fn<FetchGeneration>().mockResolvedValue([]));

    const res = await request(app).get('/api/energy/intervals');

    expect(res.status).toBe(200);
    expect(res.body.intervals).toEqual([]);
    expect(res.body.dates).toHaveLength(3);
  });

  it('maps an upstream failure to 502 UPSTREAM_ERROR', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const app = buildApp(vi.fn<FetchGeneration>().mockRejectedValue(new IntegrationError('down')));

    const res = await request(app).get('/api/energy/intervals');

    expect(res.status).toBe(502);
    expect(res.body.code).toBe('UPSTREAM_ERROR');
  });

  it('maps an unexpected failure to 500 INTERNAL_ERROR', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const app = buildApp(vi.fn<FetchGeneration>().mockRejectedValue(new Error('boom')));

    const res = await request(app).get('/api/energy/intervals');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ code: 'INTERNAL_ERROR', message: 'Unexpected server error' });
  });
});
