import { EnergyService } from '../src/modules/energy/energy.service.js';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

describe('GET /health', () => {
  it('returns ok', async () => {
    const app = createApp({ CORS_ORIGIN: 'http://localhost:5173' }, { energyService: new EnergyService({ fetchGeneration: async () => [] }) });
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('loadConfig', () => {
  it('applies defaults when optional vars are missing', () => {
    const config = loadConfig({ CORS_ORIGIN: 'http://localhost:5173' });
    expect(config.PORT).toBe(3001);
    expect(config.CARBON_API_BASE_URL).toBe('https://api.carbonintensity.org.uk');
  });

  it('throws when CORS_ORIGIN is missing', () => {
    expect(() => loadConfig({})).toThrow(/CORS_ORIGIN/);
  });

  it('throws when PORT is invalid', () => {
    expect(() => loadConfig({ CORS_ORIGIN: 'http://x.test', PORT: 'abc' })).toThrow(/PORT/);
  });
});
