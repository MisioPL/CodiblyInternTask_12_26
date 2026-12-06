import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';

describe('security headers', () => {
  const paths = ['/health', '/api/chargers', '/api/does-not-exist'];

  it.each(paths)('are on the answer to %s, whatever its status', async (path) => {
    const res = await request(buildApp()).get(path);

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['strict-transport-security']).toContain('max-age=');
  });

  it('are on an error answer too', async () => {
    const res = await request(buildApp()).post('/api/accounts').send({});

    expect(res.status).toBe(400);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('allow the frontend, at another address, to read the answers', async () => {
    const res = await request(buildApp()).get('/api/chargers').set('Origin', 'http://localhost:5173');

    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.headers['access-control-allow-origin']).toBeDefined();
  });

  it('do not tell which framework answers', async () => {
    const res = await request(buildApp()).get('/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
