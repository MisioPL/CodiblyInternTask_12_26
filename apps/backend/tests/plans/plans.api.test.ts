import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IntegrationError } from '../../src/shared/errors/IntegrationError.js';
import { logger } from '../../src/shared/logger.js';
import type { ChargersRepository } from '../../src/modules/chargers/chargers.repository.js';
import type { ChargerDto } from '../../src/modules/chargers/chargers.types.js';
import { buildApp, type FetchGeneration } from '../helpers/app.js';
import {
  CHARGER_1,
  CHARGER_2,
  InMemoryReservations,
  MEMORY_CHARGERS,
  USER_A,
} from '../helpers/memoryReservations.js';
import { makeSlots } from '../helpers/slots.js';

// "Now" in buildApp is 2026-12-03T10:00Z, so slot 0 is today 00:00Z, tomorrow starts at 48 and
// the forecast ends with slot 143 (2026-12-05 23:30Z). Wind is 20 except for two peaks of two
// hours at 2026-12-05 02:00-04:00Z (slots 100-103) and 06:00-08:00Z (slots 108-111).
const PEAKS = [
  [100, 104],
  [108, 112],
] as const;

function forecast(peaks: readonly (readonly [number, number])[] = PEAKS): FetchGeneration {
  return vi.fn<FetchGeneration>().mockResolvedValue(
    makeSlots('2026-12-03T00:00:00Z', 144, (index) => ({
      wind: peaks.some(([from, to]) => index >= from && index < to) ? 80 : 20,
    })),
  );
}

const charger = (id: string, code: string, city: string): ChargerDto => ({
  id,
  code,
  name: code,
  location: `${city}, somewhere`,
  city,
});
const SAME_CITY: ChargersRepository = {
  findAll: async () => [charger(CHARGER_1, 'LON-01', 'London'), charger(CHARGER_2, 'LON-02', 'London')],
};
const TWO_CITIES: ChargersRepository = {
  findAll: async () => [charger(CHARGER_1, 'LON-01', 'London'), charger(CHARGER_2, 'MAN-01', 'Manchester')],
};

function setup(options: { fetch?: FetchGeneration; chargers?: ChargersRepository; now?: () => Date } = {}) {
  const repository = new InMemoryReservations();
  const app = buildApp(options.fetch ?? forecast(), options.now, {
    chargers: options.chargers ?? SAME_CITY,
    reservations: repository,
  });
  const reserve = (chargerId: string, start: string, end: string) =>
    repository.create({ chargerId, userId: USER_A, startsAt: new Date(start), endsAt: new Date(end) });
  const plan = (query = 'hours=4') => request(app).get(`/api/charging-plan?${query}`);
  return { app, repository, reserve, plan };
}

const FIRST_PEAK = ['2026-12-05T02:00:00.000Z', '2026-12-05T04:00:00.000Z'];
const SECOND_PEAK = ['2026-12-05T06:00:00.000Z', '2026-12-05T08:00:00.000Z'];
const FORECAST_END = '2026-12-06T00:00:00.000Z';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/charging-plan', () => {
  it('offers a continuous plan and a cleaner one with a break', async () => {
    const res = await setup().plan();

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toMatchObject({
      hours: 4,
      maxParts: 3,
      sources: ['biomass', 'nuclear', 'hydro', 'wind', 'solar'],
      readyBy: FORECAST_END,
      searchRange: { until: FORECAST_END, complete: true },
    });
    expect(res.body.variants.map((variant: { kind: string }) => variant.kind)).toEqual([
      'CONTINUOUS',
      'WITH_BREAKS',
    ]);

    const [continuous, withBreaks] = res.body.variants;
    expect(continuous.cleanShare).toBe(50);
    expect(continuous.parts).toHaveLength(1);
    expect(continuous.parts[0]).toMatchObject({ hours: 4, chargerId: CHARGER_1, cleanShare: 50 });
    expect(withBreaks).toMatchObject({ cleanShare: 80, city: 'London' });
    expect(withBreaks.parts).toEqual([
      { start: FIRST_PEAK[0], end: FIRST_PEAK[1], hours: 2, chargerId: CHARGER_1, cleanShare: 80 },
      { start: SECOND_PEAK[0], end: SECOND_PEAK[1], hours: 2, chargerId: CHARGER_1, cleanShare: 80 },
    ]);
  });

  it('searches up to the same moment as the window search, from the next hour instead of tomorrow', async () => {
    const { app, plan } = setup();

    const window = await request(app).get('/api/charging-window?hours=4');
    const res = await plan();

    expect(res.body.searchRange).toEqual(window.body.searchRange);
    expect(res.body.readyBy).toBe(window.body.searchRange.until);
  });

  it('keeps the parts in time order, whole hours long, and as long in total as asked', async () => {
    const res = await setup().plan('hours=5');

    for (const variant of res.body.variants) {
      const parts = variant.parts as { start: string; end: string; hours: number }[];
      expect(parts.reduce((sum, part) => sum + part.hours, 0)).toBe(5);
      parts.forEach((part, index) => {
        expect(new Date(part.end).getTime() - new Date(part.start).getTime()).toBe(part.hours * 3_600_000);
        expect(new Date(part.start).getUTCMinutes()).toBe(0);
        if (index > 0) {
          expect(new Date(part.start).getTime()).toBeGreaterThanOrEqual(
            new Date(parts[index - 1]!.end).getTime(),
          );
        }
      });
    }
  });

  it('only returns the continuous plan when asked for one part', async () => {
    const res = await setup().plan('hours=4&maxParts=1');

    expect(res.status).toBe(200);
    expect(res.body.maxParts).toBe(1);
    expect(res.body.variants.map((variant: { kind: string }) => variant.kind)).toEqual(['CONTINUOUS']);
  });

  it('skips the sources that were not asked for', async () => {
    // Wind is the only source with a peak, so choosing solar only gives a flat forecast.
    const res = await setup().plan('hours=3&sources=solar');

    expect(res.body.sources).toEqual(['solar']);
    expect(res.body.variants).toHaveLength(1);
    expect(res.body.variants[0].cleanShare).toBe(0);
  });

  describe('chargers', () => {
    it('moves between chargers of one city when each is free for one peak', async () => {
      const { plan, reserve } = setup();
      await reserve(CHARGER_1, SECOND_PEAK[0]!, SECOND_PEAK[1]!);
      await reserve(CHARGER_2, FIRST_PEAK[0]!, FIRST_PEAK[1]!);

      const res = await plan();

      expect(res.body.variants.map((variant: { kind: string }) => variant.kind)).toEqual([
        'CONTINUOUS',
        'WITH_CHARGER_CHANGE',
      ]);
      const change = res.body.variants[1];
      expect(change.cleanShare).toBe(80);
      expect(change.parts.map((part: { chargerId: string }) => part.chargerId)).toEqual([
        CHARGER_1,
        CHARGER_2,
      ]);
    });

    it('does not move between cities', async () => {
      const { plan, reserve } = setup({ chargers: TWO_CITIES });
      await reserve(CHARGER_1, SECOND_PEAK[0]!, SECOND_PEAK[1]!);
      await reserve(CHARGER_2, FIRST_PEAK[0]!, FIRST_PEAK[1]!);

      const res = await plan();

      expect(res.body.variants.map((variant: { kind: string }) => variant.kind)).toEqual(['CONTINUOUS']);
      expect(res.body.variants[0].cleanShare).toBeLessThan(80);
    });

    it('names the city of the plan', async () => {
      const res = await setup({ chargers: TWO_CITIES }).plan('hours=2');

      expect(res.body.variants[0].city).toBe('London');
    });

    it('does not offer a charger that is taken', async () => {
      const { plan, reserve } = setup();
      await reserve(CHARGER_1, FIRST_PEAK[0]!, FIRST_PEAK[1]!);
      await reserve(CHARGER_1, SECOND_PEAK[0]!, SECOND_PEAK[1]!);

      const res = await plan();

      for (const variant of res.body.variants) {
        for (const part of variant.parts) expect(part.chargerId).toBe(CHARGER_2);
      }
      expect(res.body.variants[1].cleanShare).toBe(80);
    });

    it('treats a reservation on the half hour as taking both hours it touches', async () => {
      const { plan, reserve } = setup({
        chargers: { findAll: async () => [charger(CHARGER_1, 'LON-01', 'London')] },
      });
      // 02:30-03:30 touches the hours 02:00 and 03:00, which spoils the first peak.
      await reserve(CHARGER_1, '2026-12-05T02:30:00Z', '2026-12-05T03:30:00Z');

      const res = await plan('hours=2&readyBy=2026-12-05T05:00:00Z');

      expect(res.status).toBe(200);
      const [first] = res.body.variants[0].parts;
      expect(new Date(first.start).getTime()).not.toBe(new Date(FIRST_PEAK[0]!).getTime());
      expect(res.body.variants[0].cleanShare).toBeLessThan(80);
    });

    it('returns not-enough-data when every charger is taken for the whole time', async () => {
      const { plan, reserve } = setup();
      await reserve(CHARGER_1, '2026-12-03T10:00:00Z', '2026-12-04T10:00:00Z');
      await reserve(CHARGER_2, '2026-12-03T10:00:00Z', '2026-12-04T10:00:00Z');
      const res = await plan('hours=6&readyBy=2026-12-04T10:00:00Z');

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('NOT_ENOUGH_DATA');
    });
  });

  describe('city and start', () => {
    it('plans only in the chosen city', async () => {
      const res = await setup({ chargers: TWO_CITIES }).plan('hours=2&city=Manchester');

      expect(res.status).toBe(200);
      for (const variant of res.body.variants) {
        expect(variant.city).toBe('Manchester');
        for (const part of variant.parts) expect(part.chargerId).toBe(CHARGER_2);
      }
    });

    it('rejects a city without chargers', async () => {
      const res = await setup().plan('hours=2&city=Paris');

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('UNKNOWN_CITY');
    });

    it('starts no earlier than the requested start', async () => {
      const res = await setup().plan('hours=2&from=2026-12-05T05:00:00Z');

      expect(res.status).toBe(200);
      for (const part of res.body.variants[0].parts) {
        expect(new Date(part.start).getTime()).toBeGreaterThanOrEqual(
          new Date('2026-12-05T05:00:00Z').getTime(),
        );
      }
      expect(res.body.variants[0].parts[0].start).toBe(SECOND_PEAK[0]);
    });

    it('rejects a start more than 31 days ahead', async () => {
      const res = await setup().plan('hours=2&from=2027-02-01T00:00:00Z');

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('TOO_FAR');
    });
  });

  describe('time', () => {
    it('starts no earlier than the next full hour after now', async () => {
      // Slots 20-23 (10:00-12:00Z) are the peak; at 10:30 only the hour from 11:00 is left.
      const { plan } = setup({ fetch: forecast([[20, 24]]), now: () => new Date('2026-12-03T10:30:00Z') });

      const res = await plan('hours=1&readyBy=2026-12-03T14:00:00Z');

      expect(res.body.variants[0].parts[0]).toMatchObject({
        start: '2026-12-03T11:00:00.000Z',
        end: '2026-12-03T12:00:00.000Z',
        cleanShare: 80,
      });
    });

    it('starts after now even when now is exactly on the hour', async () => {
      const { plan } = setup({ fetch: forecast([[20, 24]]), now: () => new Date('2026-12-03T10:00:00Z') });

      const res = await plan('hours=1&readyBy=2026-12-03T14:00:00Z');

      expect(res.body.variants[0].parts[0].start).toBe('2026-12-03T11:00:00.000Z');
    });

    it('finishes every part before the time it has to be ready by', async () => {
      const res = await setup().plan('hours=4&readyBy=2026-12-05T07:00:00Z');

      expect(res.body.readyBy).toBe('2026-12-05T07:00:00.000Z');
      expect(res.body.searchRange.complete).toBe(true);
      for (const variant of res.body.variants) {
        for (const part of variant.parts) {
          expect(new Date(part.end).getTime()).toBeLessThanOrEqual(
            new Date('2026-12-05T07:00:00Z').getTime(),
          );
        }
      }
    });

    it('rounds the ready-by time down to a half hour, the step of the search', async () => {
      const res = await setup().plan('hours=2&readyBy=2026-12-05T07:45:00Z');

      expect(res.body.readyBy).toBe('2026-12-05T07:30:00.000Z');
    });

    it('stops at the end of the forecast and says so when the time is later', async () => {
      const res = await setup().plan('hours=2&readyBy=2026-12-20T12:00:00Z');

      expect(res.status).toBe(200);
      expect(res.body.readyBy).toBe(FORECAST_END);
      expect(res.body.searchRange).toEqual({ until: FORECAST_END, complete: false });
    });

    it('rejects a time that has already passed', async () => {
      const res = await setup().plan('hours=2&readyBy=2026-12-03T09:00:00Z');

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('IN_PAST');
    });

    it('rejects a time that is right now', async () => {
      const res = await setup().plan('hours=2&readyBy=2026-12-03T10:00:00Z');

      expect(res.body.code).toBe('IN_PAST');
    });

    it('rejects a time more than 31 days ahead, and accepts the last moment that is allowed', async () => {
      const tooFar = await setup().plan('hours=2&readyBy=2027-01-03T10:00:01Z');
      const limit = await setup().plan('hours=2&readyBy=2027-01-03T10:00:00Z');

      expect(tooFar.status).toBe(422);
      expect(tooFar.body.code).toBe('TOO_FAR');
      expect(tooFar.body.details.latestStart).toBe('2027-01-03T10:00:00.000Z');
      expect(limit.status).toBe(200);
      expect(limit.body.searchRange.complete).toBe(false);
    });

    it('returns not-enough-data when there is no room for the charge before that time', async () => {
      // The search starts at 10:00 (now is on a half hour), so only three hours fit before 13:00.
      const res = await setup().plan('hours=4&readyBy=2026-12-03T13:00:00Z');

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('NOT_ENOUGH_DATA');
    });
  });

  describe('forecast', () => {
    it('does not use an hour that is missing one of its half-hour slots', async () => {
      const slots = makeSlots('2026-12-03T00:00:00Z', 144, (index) => ({
        wind: index >= 100 && index < 104 ? 80 : 20,
      })).filter((_, index) => index !== 101);
      const { plan } = setup({ fetch: vi.fn<FetchGeneration>().mockResolvedValue(slots) });

      const res = await plan('hours=2&readyBy=2026-12-05T05:00:00Z');

      expect(res.status).toBe(200);
      // The hour 01:00-02:00 has only one slot, so it cannot be part of a plan.
      for (const part of res.body.variants[0].parts) {
        expect(part.start).not.toBe('2026-12-05T01:00:00.000Z');
        expect(part.end).not.toBe('2026-12-05T02:00:00.000Z');
      }
    });

    it('plans from the data that is there when the forecast ends early', async () => {
      const slots = makeSlots('2026-12-03T00:00:00Z', 100, () => ({ wind: 50 }));
      const { plan } = setup({ fetch: vi.fn<FetchGeneration>().mockResolvedValue(slots) });

      const res = await plan('hours=3');

      expect(res.status).toBe(200);
      expect(res.body.readyBy).toBe('2026-12-05T02:00:00.000Z');
    });

    it('returns not-enough-data when the forecast has nothing left', async () => {
      const slots = makeSlots('2026-12-02T00:00:00Z', 24, () => ({ wind: 50 }));
      const { plan } = setup({ fetch: vi.fn<FetchGeneration>().mockResolvedValue(slots) });

      const res = await plan('hours=2');

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('NOT_ENOUGH_DATA');
    });

    it('reports an unavailable provider as 502', async () => {
      vi.spyOn(logger, 'error').mockImplementation(() => undefined);
      const failing = vi.fn<FetchGeneration>().mockRejectedValue(new IntegrationError('down'));

      const res = await setup({ fetch: failing }).plan();

      expect(res.status).toBe(502);
      expect(res.body.code).toBe('UPSTREAM_ERROR');
    });
  });

  describe('validation', () => {
    it.each([
      'hours=0',
      'hours=7',
      'hours=abc',
      '',
      'hours=3&maxParts=0',
      'hours=3&maxParts=4',
      'hours=3&readyBy=tomorrow',
      'hours=3&readyBy=2026-12-05T07:00:00',
      'hours=3&sources=coal',
    ])('rejects %j with 400', async (query) => {
      const res = await setup().plan(query);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('does not need a user header', async () => {
      const res = await setup().plan('hours=2');

      expect(res.status).toBe(200);
    });
  });

  describe('without chargers', () => {
    it('returns not-enough-data', async () => {
      const res = await setup({ chargers: { findAll: async () => [] } }).plan('hours=2');

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('NOT_ENOUGH_DATA');
    });
  });

  it('is the same as the plan computed again after a reservation is cancelled', async () => {
    const { plan, reserve, repository } = setup();
    const before = (await plan()).body;
    const created = await reserve(CHARGER_1, FIRST_PEAK[0]!, FIRST_PEAK[1]!);
    const during = (await plan()).body;
    await repository.cancelOwned(created.id, USER_A, new Date(0));
    const after = (await plan()).body;

    expect(during).not.toEqual(before);
    expect(after).toEqual(before);
  });

  it('works with the default test chargers too', async () => {
    const res = await setup({ chargers: MEMORY_CHARGERS }).plan('hours=2');

    expect(res.status).toBe(200);
  });
});
