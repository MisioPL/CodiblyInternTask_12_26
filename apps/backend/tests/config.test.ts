import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const BASE = {
  CORS_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
};

describe('loadConfig', () => {
  it('applies defaults for the optional settings', () => {
    expect(loadConfig(BASE)).toMatchObject({
      PORT: 3001,
      TRUST_PROXY: 0,
      RATE_LIMIT_PER_MINUTE: 120,
      CARBON_API_BASE_URL: 'https://api.carbonintensity.org.uk',
    });
  });

  it('reads proxy and rate limit settings from strings', () => {
    const config = loadConfig({ ...BASE, TRUST_PROXY: '1', RATE_LIMIT_PER_MINUTE: '30', PORT: '8080' });

    expect(config).toMatchObject({ TRUST_PROXY: 1, RATE_LIMIT_PER_MINUTE: 30, PORT: 8080 });
  });

  it('requires CORS_ORIGIN', () => {
    expect(() => loadConfig({})).toThrow(/CORS_ORIGIN/);
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({ CORS_ORIGIN: BASE.CORS_ORIGIN })).toThrow(/DATABASE_URL/);
  });

  it.each([['postgresql://user:pass@host/db?sslmode=require'], ['postgres://user:pass@host:5432/db']])(
    'accepts the Postgres connection string %s',
    (url) => {
      expect(loadConfig({ ...BASE, DATABASE_URL: url }).DATABASE_URL).toBe(url);
    },
  );

  it.each([['not a url'], ['http://localhost:5432/db'], ['mysql://user:pass@host/db']])(
    'rejects DATABASE_URL=%s',
    (url) => {
      expect(() => loadConfig({ ...BASE, DATABASE_URL: url })).toThrow(/DATABASE_URL/);
    },
  );

  it('does not put the connection string in the error message', () => {
    const load = () => loadConfig({ ...BASE, DATABASE_URL: 'http://user:secret@host/db' });

    expect(load).toThrow(/DATABASE_URL/);
    expect(load).not.toThrow(/secret/);
  });

  it('rejects an origin that is not a URL', () => {
    expect(() => loadConfig({ CORS_ORIGIN: 'not a url' })).toThrow(/CORS_ORIGIN/);
  });

  it.each([['0'], ['-5'], ['1.5'], ['many']])('rejects RATE_LIMIT_PER_MINUTE=%s', (value) => {
    expect(() => loadConfig({ ...BASE, RATE_LIMIT_PER_MINUTE: value })).toThrow(/RATE_LIMIT_PER_MINUTE/);
  });

  it.each([['-1'], ['0.5'], ['x']])('rejects TRUST_PROXY=%s', (value) => {
    expect(() => loadConfig({ ...BASE, TRUST_PROXY: value })).toThrow(/TRUST_PROXY/);
  });

  it('rejects an out-of-range port', () => {
    expect(() => loadConfig({ ...BASE, PORT: '70000' })).toThrow(/PORT/);
  });
});

describe('loadConfig: sessions', () => {
  const SECRET = 'x'.repeat(32);

  it('has a development secret and a limit for sign-in attempts by default', () => {
    expect(loadConfig(BASE)).toMatchObject({
      AUTH_RATE_LIMIT_PER_MINUTE: 10,
      ANONYMOUS_RATE_LIMIT_PER_MINUTE: 60,
    });
    expect(loadConfig(BASE).SESSION_SECRET.length).toBeGreaterThanOrEqual(32);
  });

  it('requires the secret in production', () => {
    expect(() => loadConfig({ ...BASE, NODE_ENV: 'production' })).toThrow(/SESSION_SECRET/);
  });

  it('takes the secret that is given', () => {
    expect(loadConfig({ ...BASE, NODE_ENV: 'production', SESSION_SECRET: SECRET }).SESSION_SECRET).toBe(
      SECRET,
    );
  });

  it('refuses a secret that is short', () => {
    expect(() => loadConfig({ ...BASE, SESSION_SECRET: 'short' })).toThrow(/SESSION_SECRET/);
  });
});
