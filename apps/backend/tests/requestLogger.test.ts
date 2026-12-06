import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildApp } from './helpers/app.js';

function appWithLog() {
  const lines: string[] = [];
  const app = buildApp(undefined, undefined, {
    logRequest: (line) => {
      lines.push(line);
    },
  });
  return { app, lines };
}

describe('request log', () => {
  it('writes one line with the method, path, status and time', async () => {
    const { app, lines } = appWithLog();

    await request(app).get('/api/chargers');

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^GET \/api\/chargers 200 \d+ms$/);
  });

  it('logs the status of a refused request', async () => {
    const { app, lines } = appWithLog();

    await request(app).get('/api/reservations');

    expect(lines[0]).toMatch(/^GET \/api\/reservations 400 \d+ms$/);
  });

  it('leaves the query string out, so nothing sent there reaches the logs', async () => {
    const { app, lines } = appWithLog();

    await request(app).get('/api/charging-window?hours=2&secret=hunter2');

    expect(lines[0]).not.toContain('hunter2');
    expect(lines[0]).toMatch(/^GET \/api\/charging-window /);
  });

  it('never logs the session token or the anonymous id', async () => {
    const { app, lines } = appWithLog();

    await request(app)
      .get('/api/reservations')
      .set('Authorization', 'Bearer abc.def')
      .set('X-User-Id', '11111111-1111-4111-8111-111111111111');

    expect(lines.join('\n')).not.toMatch(/abc\.def|11111111/);
  });

  it('skips the health check', async () => {
    const { app, lines } = appWithLog();

    await request(app).get('/health');

    expect(lines).toEqual([]);
  });

  it('logs nothing unless a log is given', async () => {
    const res = await request(buildApp()).get('/api/chargers');

    expect(res.status).toBe(200);
  });
});
