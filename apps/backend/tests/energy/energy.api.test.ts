import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import type { CarbonClient } from '../../src/modules/energy/carbon.client.js';
import { EnergyService } from '../../src/modules/energy/energy.service.js';
import { IntegrationError } from '../../src/shared/errors/IntegrationError.js';
import { logger } from '../../src/shared/logger.js';
import { makeSlots } from '../helpers/slots.js';

type Fetch = CarbonClient['fetchGeneration'];
const NOW = () => new Date('2026-12-03T10:00:00Z');

function appWith(fetchGeneration: Fetch) {
  const energyService = new EnergyService({ fetchGeneration }, NOW);
  return createApp({ CORS_ORIGIN: 'http://localhost:5173' }, { energyService });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/energy/mix', () => {
  it('returns three days with mix, clean share and completeness', async () => {
    const slots = [
      ...makeSlots('2026-12-03T00:00:00Z', 48, () => ({ wind: 20, gas: 80 })),
      ...makeSlots('2026-12-04T00:00:00Z', 48, () => ({ wind: 60, gas: 40 })),
      ...makeSlots('2026-12-05T00:00:00Z', 45, () => ({ wind: 40, gas: 60 })),
    ];
    const app = appWith(vi.fn<Fetch>().mockResolvedValue(slots));

    const res = await request(app).get('/api/energy/mix');

    expect(res.status).toBe(200);
    expect(res.body.cleanestDate).toBe('2026-12-04');
    expect(res.body.days).toHaveLength(3);
    expect(res.body.days[0]).toMatchObject({
      date: '2026-12-03',
      cleanShare: 20,
      slots: 48,
      expectedSlots: 48,
      complete: true,
    });
    expect(res.body.days[2]).toMatchObject({ slots: 45, expectedSlots: 48, complete: false });
    expect(res.body.days[0].mix).toContainEqual({ fuel: 'wind', perc: 20 });
  });

  it('still answers when the API returned no data at all', async () => {
    const app = appWith(vi.fn<Fetch>().mockResolvedValue([]));

    const res = await request(app).get('/api/energy/mix');

    expect(res.status).toBe(200);
    expect(res.body.cleanestDate).toBeNull();
    expect(res.body.days.every((day: { cleanShare: unknown }) => day.cleanShare === null)).toBe(
      true,
    );
  });

  it('maps an upstream failure to 502 UPSTREAM_ERROR', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const app = appWith(vi.fn<Fetch>().mockRejectedValue(new IntegrationError('Carbon API down')));

    const res = await request(app).get('/api/energy/mix');

    expect(res.status).toBe(502);
    expect(res.body).toEqual({
      code: 'UPSTREAM_ERROR',
      message: 'Energy data provider is unavailable or returned invalid data',
    });
  });

  it('maps an unexpected failure to 500 INTERNAL_ERROR without leaking details', async () => {
    const log = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const app = appWith(vi.fn<Fetch>().mockRejectedValue(new Error('secret stack detail')));

    const res = await request(app).get('/api/energy/mix');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ code: 'INTERNAL_ERROR', message: 'Unexpected server error' });
    expect(JSON.stringify(res.body)).not.toContain('secret');
    expect(log).toHaveBeenCalled();
  });
});

describe('error handling', () => {
  it('returns 404 NOT_FOUND in the standard format for unknown routes', async () => {
    const app = appWith(vi.fn<Fetch>());

    const res = await request(app).get('/api/nope');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ code: 'NOT_FOUND', message: 'Resource not found' });
  });

  it('returns 400 VALIDATION_ERROR for malformed JSON bodies', async () => {
    const app = appWith(vi.fn<Fetch>());

    const res = await request(app)
      .post('/api/energy/mix')
      .set('Content-Type', 'application/json')
      .send('{not json');

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('CORS', () => {
  it('allows only the configured origin', async () => {
    const app = appWith(vi.fn<Fetch>().mockResolvedValue([]));

    const res = await request(app).get('/health').set('Origin', 'http://localhost:5173');

    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });
});
