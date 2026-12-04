import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { buildApp, type FetchGeneration } from './helpers/app.js';
import { makeSlots } from './helpers/slots.js';

const fetchGeneration = () =>
  vi.fn<FetchGeneration>().mockResolvedValue(makeSlots('2026-12-03T00:00:00Z', 144));

describe('rate limiting', () => {
  it('answers 429 with an error body once the limit is exceeded', async () => {
    const app = buildApp(fetchGeneration(), undefined, { rateLimit: 3 });

    for (let call = 0; call < 3; call += 1) {
      expect((await request(app).get('/api/energy/mix')).status).toBe(200);
    }
    const res = await request(app).get('/api/energy/mix');

    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      code: 'RATE_LIMITED',
      message: 'Too many requests, please try again later',
    });
  });

  it('exposes the limit in the standard RateLimit headers', async () => {
    const app = buildApp(fetchGeneration(), undefined, { rateLimit: 5 });

    const res = await request(app).get('/api/energy/mix');

    expect(res.headers['ratelimit-policy']).toContain('5');
    expect(res.headers['ratelimit']).toContain('remaining=4');
    expect(res.headers['x-ratelimit-limit']).toBeUndefined();
  });

  it('counts all API routes together', async () => {
    const app = buildApp(fetchGeneration(), undefined, { rateLimit: 2 });

    await request(app).get('/api/energy/mix');
    await request(app).get('/api/charging-window?hours=2');
    const res = await request(app).get('/api/energy/intervals');

    expect(res.status).toBe(429);
  });

  it('limits unknown API paths as well', async () => {
    const app = buildApp(fetchGeneration(), undefined, { rateLimit: 1 });

    await request(app).get('/api/nothing');
    const res = await request(app).get('/api/nothing');

    expect(res.status).toBe(429);
  });

  it('never limits the health check', async () => {
    const app = buildApp(fetchGeneration(), undefined, { rateLimit: 1 });

    for (let call = 0; call < 5; call += 1) {
      expect((await request(app).get('/health')).status).toBe(200);
    }
  });

  it('counts clients separately by forwarded IP behind a trusted proxy', async () => {
    const app = buildApp(fetchGeneration(), undefined, { rateLimit: 1, trustProxy: 1 });

    const firstClient = () => request(app).get('/api/energy/mix').set('X-Forwarded-For', '203.0.113.1');
    const secondClient = () => request(app).get('/api/energy/mix').set('X-Forwarded-For', '203.0.113.2');

    expect((await firstClient()).status).toBe(200);
    expect((await firstClient()).status).toBe(429);
    expect((await secondClient()).status).toBe(200);
  });

  it('still serves valid requests after a limited one for another client', async () => {
    const app = buildApp(fetchGeneration(), undefined, { rateLimit: 1, trustProxy: 1 });
    const call = (ip: string) => request(app).get('/api/energy/mix').set('X-Forwarded-For', ip);

    await call('203.0.113.1');
    await call('203.0.113.1');

    expect((await call('203.0.113.9')).status).toBe(200);
  });
});
