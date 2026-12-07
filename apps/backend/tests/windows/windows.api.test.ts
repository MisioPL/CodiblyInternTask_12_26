import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IntegrationError } from '../../src/shared/errors/IntegrationError.js';
import { logger } from '../../src/shared/logger.js';
import { buildApp, type FetchGeneration } from '../helpers/app.js';
import { makeSlots } from '../helpers/slots.js';

// "Now" in buildApp is 2026-12-03T10:00Z, so index 0 is today 00:00Z and tomorrow starts at 48.
function forecast(build: (index: number) => { wind?: number; solar?: number }): FetchGeneration {
  const slots = makeSlots('2026-12-03T00:00:00Z', 144, build);
  return vi.fn<FetchGeneration>().mockResolvedValue(slots);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/charging-window', () => {
  it('returns the best window with comparison and context', async () => {
    const app = buildApp(
      forecast((index) => {
        if (index >= 100 && index < 104) return { wind: 80 };
        if (index >= 72 && index < 76) return { wind: 0 };
        return { wind: 20 };
      }),
    );

    const res = await request(app).get('/api/charging-window?hours=2');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      start: '2026-12-05T02:00:00.000Z',
      end: '2026-12-05T04:00:00.000Z',
      cleanShare: 80,
      hours: 2,
      sources: ['biomass', 'nuclear', 'hydro', 'wind', 'solar'],
      comparison: {
        fromNow: { start: '2026-12-03T10:00:00.000Z', end: '2026-12-03T12:00:00.000Z', cleanShare: 20 },
        worst: { start: '2026-12-04T12:00:00.000Z', end: '2026-12-04T14:00:00.000Z', cleanShare: 0 },
      },
    });
    expect(res.body.searchRange).toEqual({ until: '2026-12-06T00:00:00.000Z', complete: true });
    expect(res.body.context[0]).toEqual({ from: '2026-12-04T20:00:00.000Z', cleanShare: 20 });
    expect(res.body.context).toHaveLength(28);
  });

  it('finds a window across midnight', async () => {
    const app = buildApp(forecast((index) => ({ wind: index >= 94 && index < 98 ? 90 : 10 })));

    const res = await request(app).get('/api/charging-window?hours=2');

    expect(res.status).toBe(200);
    expect(res.body.start).toBe('2026-12-04T23:00:00.000Z');
    expect(res.body.end).toBe('2026-12-05T01:00:00.000Z');
  });

  it('narrows the search to the requested sources', async () => {
    const app = buildApp(
      forecast((index) => (index < 96 ? { wind: 10, solar: 70 } : { wind: 60, solar: 0 })),
    );

    const all = await request(app).get('/api/charging-window?hours=1');
    const windOnly = await request(app).get('/api/charging-window?hours=1&sources=wind');

    expect(all.body.cleanShare).toBe(80);
    expect(windOnly.body.sources).toEqual(['wind']);
    expect(windOnly.body.cleanShare).toBe(60);
    expect(windOnly.body.start).toBe('2026-12-05T00:00:00.000Z');
  });

  it.each([
    ['missing hours', ''],
    ['zero hours', '?hours=0'],
    ['too many hours', '?hours=7'],
    ['fractional hours', '?hours=2.5'],
    ['non-numeric hours', '?hours=abc'],
    ['a non-clean source', '?hours=3&sources=gas'],
    ['an unknown source', '?hours=3&sources=fusion'],
    ['an empty source list', '?hours=3&sources='],
  ])('rejects %s with 400 VALIDATION_ERROR', async (_name, query) => {
    const fetchGeneration = forecast(() => ({ wind: 10 }));
    const app = buildApp(fetchGeneration);

    const res = await request(app).get(`/api/charging-window${query}`);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: expect.any(String) })]),
    );
    expect(fetchGeneration).not.toHaveBeenCalled();
  });

  it('names the offending parameter in the validation details', async () => {
    const app = buildApp(forecast(() => ({ wind: 10 })));

    const res = await request(app).get('/api/charging-window?hours=9');

    expect(res.body.details[0].path).toBe('hours');
  });

  it('returns 422 NOT_ENOUGH_DATA when the forecast ends before the search starts', async () => {
    // Now is 10:00, so these slots (00:00-09:30) are all in the past.
    const onlyToday = vi
      .fn<FetchGeneration>()
      .mockResolvedValue(makeSlots('2026-12-03T00:00:00Z', 20, () => ({ wind: 50 })));
    const app = buildApp(onlyToday);

    const res = await request(app).get('/api/charging-window?hours=3');

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('NOT_ENOUGH_DATA');
    expect(typeof res.body.message).toBe('string');
  });

  it('returns 422 NOT_ENOUGH_DATA when the API returned nothing', async () => {
    const app = buildApp(vi.fn<FetchGeneration>().mockResolvedValue([]));

    const res = await request(app).get('/api/charging-window?hours=1');

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('NOT_ENOUGH_DATA');
  });

  it('returns 502 UPSTREAM_ERROR when the Carbon API fails', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const app = buildApp(vi.fn<FetchGeneration>().mockRejectedValue(new IntegrationError('down')));

    const res = await request(app).get('/api/charging-window?hours=3');

    expect(res.status).toBe(502);
    expect(res.body.code).toBe('UPSTREAM_ERROR');
  });
});

describe('GET /api/charging-window: windows that tie', () => {
  it('lists the other windows with the same share', async () => {
    // Tomorrow starts at index 48. Two separate 2-hour stretches at 80, the rest at 20.
    const app = buildApp(
      forecast((index) => ({ wind: (index >= 60 && index < 64) || (index >= 80 && index < 84) ? 80 : 20 })),
    );

    const res = await request(app).get('/api/charging-window?hours=2');

    expect(res.body.start).toBe('2026-12-04T06:00:00.000Z');
    expect(res.body.ties).toEqual([
      { start: '2026-12-04T16:00:00.000Z', end: '2026-12-04T18:00:00.000Z', cleanShare: 80 },
    ]);
  });

  it('has no ties when there is one best window', async () => {
    const app = buildApp(forecast((index) => ({ wind: index === 100 || index === 101 ? 80 : 20 })));

    const res = await request(app).get('/api/charging-window?hours=1');

    expect(res.body.ties).toEqual([]);
  });
});
