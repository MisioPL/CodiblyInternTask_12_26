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

  it('rejects an origin that is not a URL', () => {
    expect(() => loadConfig({ CORS_ORIGIN: 'not a url' })).toThrow(/CORS_ORIGIN/);
  });

  it.each([['0'], ['-5'], ['1.5'], ['many']])('rejects RATE_LIMIT_PER_MINUTE=%s', (value) => {
    expect(() => loadConfig({ ...BASE, RATE_LIMIT_PER_MINUTE: value })).toThrow(
      /RATE_LIMIT_PER_MINUTE/,
    );
  });

  it.each([['-1'], ['0.5'], ['x']])('rejects TRUST_PROXY=%s', (value) => {
    expect(() => loadConfig({ ...BASE, TRUST_PROXY: value })).toThrow(/TRUST_PROXY/);
  });

  it('rejects an out-of-range port', () => {
    expect(() => loadConfig({ ...BASE, PORT: '70000' })).toThrow(/PORT/);
  });
});
