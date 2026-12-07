import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { buildApp, type FetchGeneration } from '../helpers/app.js';
import { InMemoryReservations, MEMORY_CHARGERS } from '../helpers/memoryReservations.js';
import { makeSlots } from '../helpers/slots.js';

// One start for every search: the next full half hour, or now when it is one. The best window, the
// comparison with starting right away, the search with free chargers and the plan all begin there.

const FORECAST_FROM = '2026-12-03T00:00:00Z';
const FORECAST_SLOTS = 144;
const slotIndex = (instant: string) => (Date.parse(instant) - Date.parse(FORECAST_FROM)) / 1_800_000;

// Wind is 90 for the two hours that begin at `peakStart` and 20 everywhere else, so the cleanest
// thing to do is to start exactly there.
function forecastWithPeakAt(peakStart: string): FetchGeneration {
  const first = slotIndex(peakStart);
  return vi.fn<FetchGeneration>().mockResolvedValue(
    makeSlots(FORECAST_FROM, FORECAST_SLOTS, (index) => ({
      wind: index >= first && index < first + 4 ? 90 : 20,
    })),
  );
}

function appAt(now: string, fetch: FetchGeneration) {
  return buildApp(fetch, () => new Date(now), {
    chargers: MEMORY_CHARGERS,
    reservations: new InMemoryReservations(),
  });
}

describe.each([
  ['14:10 is rounded up to 14:30', '2026-12-03T14:10:00Z', '2026-12-03T14:30:00.000Z'],
  ['14:30 stays 14:30', '2026-12-03T14:30:00Z', '2026-12-03T14:30:00.000Z'],
  ['14:31 is rounded up to 15:00', '2026-12-03T14:31:00Z', '2026-12-03T15:00:00.000Z'],
  ['23:40 is rounded up to midnight of the next day', '2026-12-03T23:40:00Z', '2026-12-04T00:00:00.000Z'],
  ['midnight stays midnight', '2026-12-04T00:00:00Z', '2026-12-04T00:00:00.000Z'],
  ['23:59:59 is rounded up to midnight of the next day', '2026-12-03T23:59:59Z', '2026-12-04T00:00:00.000Z'],
])('the search start when %s', (_name, now, start) => {
  const app = () => appAt(now, forecastWithPeakAt(start));

  it('is where the best window begins', async () => {
    const res = await request(app()).get('/api/charging-window?hours=2');

    expect(res.status).toBe(200);
    expect(res.body.start).toBe(start);
  });

  it('is where the comparison with starting right away begins', async () => {
    const res = await request(app()).get('/api/charging-window?hours=2');

    expect(res.body.comparison.fromNow.start).toBe(start);
    expect(res.body.comparison.fromNow).toEqual({
      start: res.body.start,
      end: res.body.end,
      cleanShare: res.body.cleanShare,
    });
  });

  it('is where the best window with a free charger begins', async () => {
    const res = await request(app()).get('/api/charging-window/available?hours=2');

    expect(res.status).toBe(200);
    expect(res.body.ideal.start).toBe(start);
  });

  it('is where the first part of a plan begins', async () => {
    const res = await request(app()).get('/api/charging-plan?hours=2');

    expect(res.status).toBe(200);
    expect(res.body.variants[0].parts[0].start).toBe(start);
  });

  it('keeps every search from using a slot before it', async () => {
    // The only clean stretch is the hour before the start: it must not be offered.
    const before = new Date(Date.parse(start) - 3_600_000).toISOString();
    const bait = vi.fn<FetchGeneration>().mockResolvedValue(
      makeSlots(FORECAST_FROM, FORECAST_SLOTS, (index) => ({
        wind: index >= slotIndex(before) && index < slotIndex(start) ? 90 : 20,
      })),
    );
    const baited = () => appAt(now, bait);

    const window = await request(baited()).get('/api/charging-window?hours=1');
    const available = await request(baited()).get('/api/charging-window/available?hours=1');
    const plan = await request(baited()).get('/api/charging-plan?hours=1');

    expect(window.body.cleanShare).toBe(20);
    expect(available.body.ideal.cleanShare).toBe(20);
    expect(plan.body.variants[0].cleanShare).toBe(20);
    for (const found of [
      window.body.start,
      available.body.ideal.start,
      plan.body.variants[0].parts[0].start,
    ]) {
      expect(Date.parse(found)).toBeGreaterThanOrEqual(Date.parse(start));
    }
  });
});

describe('a plan and the half hour', () => {
  it('may begin a part on the half hour, like a reservation', async () => {
    const app = appAt('2026-12-03T10:00:00Z', forecastWithPeakAt('2026-12-04T06:30:00Z'));

    const res = await request(app).get('/api/charging-plan?hours=2');

    expect(res.body.variants[0].parts[0]).toMatchObject({
      start: '2026-12-04T06:30:00.000Z',
      end: '2026-12-04T08:30:00.000Z',
      hours: 2,
      cleanShare: 90,
    });
  });
});

describe('the search range', () => {
  it('is complete when the forecast has every slot from the start to the end of its last day', async () => {
    const app = appAt('2026-12-03T14:10:00Z', forecastWithPeakAt('2026-12-03T14:30:00Z'));

    const res = await request(app).get('/api/charging-window?hours=2');

    expect(res.body.searchRange).toEqual({ until: '2026-12-06T00:00:00.000Z', complete: true });
  });

  it('is incomplete when the data stops before the end of the last day', async () => {
    const short = vi
      .fn<FetchGeneration>()
      .mockResolvedValue(makeSlots(FORECAST_FROM, 100, () => ({ wind: 50 })));

    const res = await request(appAt('2026-12-03T14:10:00Z', short)).get('/api/charging-window?hours=2');

    expect(res.body.searchRange.complete).toBe(false);
  });
});
