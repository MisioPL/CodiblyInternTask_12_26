import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChargersRepository } from '../../src/modules/chargers/chargers.repository.js';
import type { ChargerDto } from '../../src/modules/chargers/chargers.types.js';
import { logger } from '../../src/shared/logger.js';
import { buildApp } from '../helpers/app.js';

const CHARGERS: ChargerDto[] = [
  { id: 'a1', code: 'KRK-01', name: 'Ładowarka 1', city: 'Kraków', location: 'Kraków, Galeria Krakowska' },
  { id: 'a2', code: 'WAW-01', name: 'Ładowarka 1', city: 'Warszawa', location: 'Warszawa, Centrum Konferencyjne' },
];

const appWith = (findAll: ChargersRepository['findAll']) =>
  buildApp(undefined, undefined, { chargers: { findAll } });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/chargers', () => {
  it('returns the chargers wrapped in a "chargers" array', async () => {
    const res = await request(appWith(async () => CHARGERS)).get('/api/chargers');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ chargers: CHARGERS });
  });

  it('returns an empty list, not an error, when nothing is configured', async () => {
    const res = await request(appWith(async () => [])).get('/api/chargers');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ chargers: [] });
  });

  it('keeps the order given by the repository', async () => {
    const reversed = [...CHARGERS].reverse();

    const res = await request(appWith(async () => reversed)).get('/api/chargers');

    expect(res.body.chargers.map((charger: ChargerDto) => charger.code)).toEqual([
      'WAW-01',
      'KRK-01',
    ]);
  });

  it('ignores unknown query parameters', async () => {
    const res = await request(appWith(async () => CHARGERS)).get('/api/chargers?foo=bar&limit=1');

    expect(res.status).toBe(200);
    expect(res.body.chargers).toHaveLength(2);
  });

  it('allows the frontend origin and answers 304 for an unchanged list', async () => {
    const app = appWith(async () => CHARGERS);
    const first = await request(app).get('/api/chargers').set('Origin', 'http://localhost:5173');

    const repeat = await request(app)
      .get('/api/chargers')
      .set('If-None-Match', first.headers.etag as string);

    expect(first.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(repeat.status).toBe(304);
  });

  it('answers 500 INTERNAL_ERROR without details when the database fails', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const app = appWith(vi.fn().mockRejectedValue(new Error('password authentication failed')));

    const res = await request(app).get('/api/chargers');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ code: 'INTERNAL_ERROR', message: 'Unexpected server error' });
    expect(JSON.stringify(res.body)).not.toContain('password');
  });

  it('recovers on the next request after a failure', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const findAll = vi
      .fn<ChargersRepository['findAll']>()
      .mockRejectedValueOnce(new Error('connection reset'))
      .mockResolvedValueOnce(CHARGERS);
    const app = appWith(findAll);

    const failed = await request(app).get('/api/chargers');
    const retried = await request(app).get('/api/chargers');

    expect(failed.status).toBe(500);
    expect(retried.status).toBe(200);
  });

  it.each(['post', 'put', 'delete'] as const)('does not allow %s', async (method) => {
    const res = await request(appWith(async () => CHARGERS))[method]('/api/chargers');

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('is covered by the API rate limit', async () => {
    const app = buildApp(undefined, undefined, {
      rateLimit: 1,
      chargers: { findAll: async () => CHARGERS },
    });

    await request(app).get('/api/chargers');
    const res = await request(app).get('/api/chargers');

    expect(res.status).toBe(429);
    expect(res.body.code).toBe('RATE_LIMITED');
  });
});
