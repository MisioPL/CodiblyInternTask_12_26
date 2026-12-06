import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { IntegrationError } from '../../src/shared/errors/IntegrationError.js';
import { buildApp, type FetchGeneration } from '../helpers/app.js';
import { makeSlots } from '../helpers/slots.js';

const slots = (wind = 30) => makeSlots('2026-12-03T00:00:00Z', 144, () => ({ wind, gas: 100 - wind }));

describe.each(['/api/energy/mix', '/api/energy/intervals'])('HTTP caching of %s', (path) => {
  it('sends an ETag and a Cache-Control up to the next refresh', async () => {
    const app = buildApp(vi.fn<FetchGeneration>().mockResolvedValue(slots()));

    const res = await request(app).get(path);

    expect(res.status).toBe(200);
    expect(res.headers.etag).toMatch(/^"[0-9a-f]{16}-/);
    // 10:00 -> refresh at 10:31, so 31 minutes.
    expect(res.headers['cache-control']).toBe('public, max-age=1860');
  });

  it('answers 304 without a body when the ETag still matches', async () => {
    const app = buildApp(vi.fn<FetchGeneration>().mockResolvedValue(slots()));
    const first = await request(app).get(path);

    const res = await request(app)
      .get(path)
      .set('If-None-Match', first.headers.etag as string);

    expect(res.status).toBe(304);
    expect(res.text).toBe('');
    expect(res.headers.etag).toBe(first.headers.etag);
  });

  it('answers 200 with the data for an outdated ETag', async () => {
    const app = buildApp(vi.fn<FetchGeneration>().mockResolvedValue(slots()));

    const res = await request(app).get(path).set('If-None-Match', '"outdated"');

    expect(res.status).toBe(200);
    expect(res.body).toBeTypeOf('object');
  });

  it('uses a new ETag after the data changes', async () => {
    let clock = new Date('2026-12-03T10:00:00Z');
    const fetchGeneration = vi.fn<FetchGeneration>().mockResolvedValue(slots(30));
    const app = buildApp(fetchGeneration, () => clock, { cache: true });
    const before = await request(app).get(path);

    fetchGeneration.mockResolvedValue(slots(60));
    clock = new Date('2026-12-03T10:40:00Z');
    const after = await request(app)
      .get(path)
      .set('If-None-Match', before.headers.etag as string);

    expect(after.status).toBe(200);
    expect(after.headers.etag).not.toBe(before.headers.etag);
  });

  it('keeps the same ETag while the cached data is unchanged', async () => {
    const fetchGeneration = vi.fn<FetchGeneration>().mockResolvedValue(slots());
    const app = buildApp(fetchGeneration, undefined, { cache: true });

    const first = await request(app).get(path);
    const second = await request(app).get(path);

    expect(second.headers.etag).toBe(first.headers.etag);
    expect(fetchGeneration).toHaveBeenCalledTimes(1);
  });

  it('sends no caching headers on an upstream error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const app = buildApp(vi.fn<FetchGeneration>().mockRejectedValue(new IntegrationError('down')));

    const res = await request(app).get(path);

    expect(res.status).toBe(502);
    expect(res.headers.etag ?? '').not.toMatch(/^"[0-9a-f]{16}-/);
    expect(res.headers['cache-control']).toBeUndefined();
  });
});

describe('HTTP caching across endpoints', () => {
  it('gives mix and intervals different ETags for the same data', async () => {
    const app = buildApp(vi.fn<FetchGeneration>().mockResolvedValue(slots()));

    const mix = await request(app).get('/api/energy/mix');
    const intervals = await request(app).get('/api/energy/intervals');

    expect(mix.headers.etag).not.toBe(intervals.headers.etag);
  });

  it('does not answer 304 for one endpoint with the ETag of the other', async () => {
    const app = buildApp(vi.fn<FetchGeneration>().mockResolvedValue(slots()));
    const mix = await request(app).get('/api/energy/mix');

    const res = await request(app)
      .get('/api/energy/intervals')
      .set('If-None-Match', mix.headers.etag as string);

    expect(res.status).toBe(200);
  });
});
