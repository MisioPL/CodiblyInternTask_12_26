import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { buildApp, type FetchGeneration } from '../helpers/app.js';
import {
  CHARGER_1,
  CHARGER_2,
  InMemoryReservations,
  MEMORY_CHARGERS,
  USER_A,
  USER_B,
} from '../helpers/memoryReservations.js';
import { makeSlots } from '../helpers/slots.js';

// "Now" in buildApp is 2026-12-03T10:00Z, so index 0 is today 00:00Z and tomorrow starts at 48.
// The peak of wind 80 sits at 2026-12-05 02:00-04:00Z (indexes 100-103); everything else is 20.
function forecast(peak = [100, 104]): FetchGeneration {
  return vi.fn<FetchGeneration>().mockResolvedValue(
    makeSlots('2026-12-03T00:00:00Z', 144, (index) => ({
      wind: index >= peak[0]! && index < peak[1]! ? 80 : 20,
    })),
  );
}

function setup(fetchGeneration: FetchGeneration = forecast()) {
  const repository = new InMemoryReservations();
  const app = buildApp(fetchGeneration, undefined, { chargers: MEMORY_CHARGERS, reservations: repository });
  const reserve = (chargerId: string, start: string, end: string, userId = USER_A) =>
    repository.create({ chargerId, userId, startsAt: new Date(start), endsAt: new Date(end) });
  const available = (query = 'hours=2') => request(app).get(`/api/charging-window/available?${query}`);
  return { app, repository, reserve, available };
}

const PEAK_START = '2026-12-05T02:00:00.000Z';
const PEAK_END = '2026-12-05T04:00:00.000Z';

describe('GET /api/charging-window/available', () => {
  it('reports the ideal window as available when every charger is free', async () => {
    const res = await setup().available();

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      hours: 2,
      sources: ['biomass', 'nuclear', 'hydro', 'wind', 'solar'],
      ideal: { start: PEAK_START, end: PEAK_END, cleanShare: 80, available: true },
      bestAvailable: { start: PEAK_START, end: PEAK_END, cleanShare: 80 },
      idealShorter: null,
    });
    expect(res.body.ideal.chargerIds).toEqual([CHARGER_1, CHARGER_2]);
    expect(res.body.bestAvailable.chargerIds).toEqual([CHARGER_1, CHARGER_2]);
  });

  it('is the same window as the plain best-window search when nothing is reserved', async () => {
    const { app, available } = setup();

    const plain = await request(app).get('/api/charging-window?hours=2');
    const res = await available();

    expect(res.body.ideal).toMatchObject({
      start: plain.body.start,
      end: plain.body.end,
      cleanShare: plain.body.cleanShare,
    });
    expect(res.body.searchRange).toEqual(plain.body.searchRange);
  });

  it('lists only the chargers that are still free for the ideal window', async () => {
    const { reserve, available } = setup();
    await reserve(CHARGER_1, PEAK_START, PEAK_END);

    const res = await available();

    expect(res.body.ideal).toMatchObject({ start: PEAK_START, available: true, chargerIds: [CHARGER_2] });
    expect(res.body.bestAvailable.chargerIds).toEqual([CHARGER_2]);
  });

  it('keeps the ideal window but offers another one when every charger is taken', async () => {
    const { reserve, available } = setup();
    await reserve(CHARGER_1, PEAK_START, PEAK_END);
    await reserve(CHARGER_2, PEAK_START, PEAK_END, USER_B);

    const res = await available();

    expect(res.body.ideal).toMatchObject({
      start: PEAK_START,
      end: PEAK_END,
      available: false,
      chargerIds: [],
    });
    // The best window that avoids the taken hours is a flat one.
    expect(res.body.bestAvailable.cleanShare).toBe(20);
    expect(new Date(res.body.bestAvailable.end).getTime()).toBeLessThanOrEqual(Date.parse(PEAK_START));
    expect(res.body.idealShorter).toBeNull();
  });

  it('prefers a window that only overlaps the peak partly when it is free', async () => {
    const { reserve, available } = setup();
    await reserve(CHARGER_1, PEAK_START, '2026-12-05T03:00:00.000Z');
    await reserve(CHARGER_2, PEAK_START, '2026-12-05T03:00:00.000Z');

    const res = await available();

    // 03:00-05:00 contains one hour of the peak and is free on both chargers.
    expect(res.body.ideal.available).toBe(false);
    expect(res.body.bestAvailable).toMatchObject({
      start: '2026-12-05T03:00:00.000Z',
      end: '2026-12-05T05:00:00.000Z',
      cleanShare: 50,
    });
  });

  it('names the longest free part of the ideal window', async () => {
    const { reserve, available } = setup();
    // Charger 1 is free 03:00-04:00, charger 2 is free 02:00-03:00 (the same clean share, so the
    // earlier hour wins).
    await reserve(CHARGER_1, PEAK_START, '2026-12-05T03:00:00.000Z');
    await reserve(CHARGER_2, '2026-12-05T03:00:00.000Z', PEAK_END);

    const res = await available();

    expect(res.body.ideal.available).toBe(false);
    expect(res.body.idealShorter).toMatchObject({
      start: PEAK_START,
      end: '2026-12-05T03:00:00.000Z',
      hours: 1,
      cleanShare: 80,
      chargerIds: [CHARGER_2],
    });
  });

  it('counts a window as free when a reservation ends exactly where it starts', async () => {
    const { reserve, available } = setup();
    await reserve(CHARGER_1, '2026-12-05T00:00:00.000Z', PEAK_START);
    await reserve(CHARGER_2, PEAK_END, '2026-12-05T06:00:00.000Z');

    const res = await available();

    expect(res.body.ideal.available).toBe(true);
    expect(res.body.ideal.chargerIds).toEqual([CHARGER_1, CHARGER_2]);
  });

  it('ignores reservations that are nowhere near the window', async () => {
    const { reserve, available } = setup();
    await reserve(CHARGER_1, '2026-12-04T10:00:00.000Z', '2026-12-04T14:00:00.000Z');

    expect((await available()).body.ideal.chargerIds).toEqual([CHARGER_1, CHARGER_2]);
  });

  it('treats reservations of every user alike', async () => {
    const { reserve, available } = setup();
    await reserve(CHARGER_1, PEAK_START, PEAK_END, USER_B);

    expect((await available()).body.ideal.chargerIds).toEqual([CHARGER_2]);
  });

  it('works on the half hour', async () => {
    const { reserve, available } = setup(forecast([101, 105]));
    // The peak is 02:30-04:30. A reservation until 03:30 leaves charger 1 busy for most of it.
    await reserve(CHARGER_1, '2026-12-05T01:30:00.000Z', '2026-12-05T03:30:00.000Z');

    const res = await available();

    expect(res.body.ideal).toMatchObject({
      start: '2026-12-05T02:30:00.000Z',
      end: '2026-12-05T04:30:00.000Z',
      chargerIds: [CHARGER_2],
    });
  });

  it('answers with no available window when there are no chargers at all', async () => {
    const app = buildApp(forecast());

    const res = await request(app).get('/api/charging-window/available?hours=2');

    expect(res.status).toBe(200);
    expect(res.body.ideal).toMatchObject({ start: PEAK_START, available: false, chargerIds: [] });
    expect(res.body.bestAvailable).toBeNull();
    expect(res.body.idealShorter).toBeNull();
  });

  it('uses the selected sources', async () => {
    const { available } = setup();

    const res = await available('hours=2&sources=solar');

    expect(res.status).toBe(200);
    expect(res.body.sources).toEqual(['solar']);
    // Wind is not counted, so the whole range is flat and the first window wins: the one at the
    // start of the search (now is 10:00).
    expect(res.body.ideal).toMatchObject({ start: '2026-12-03T10:00:00.000Z', cleanShare: 0 });
  });

  it('is never cached', async () => {
    const res = await setup().available();

    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('answers 422 NOT_ENOUGH_DATA when no window of the requested length exists', async () => {
    const tooShort = vi
      .fn<FetchGeneration>()
      .mockResolvedValue(makeSlots('2026-12-04T00:00:00Z', 2, () => ({ wind: 50 })));

    const res = await setup(tooShort).available('hours=3');

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('NOT_ENOUGH_DATA');
  });

  it('answers 422 NOT_ENOUGH_DATA when the forecast ends before the search starts', async () => {
    const todayOnly = vi
      .fn<FetchGeneration>()
      .mockResolvedValue(makeSlots('2026-12-03T00:00:00Z', 20, () => ({ wind: 50 })));

    const res = await setup(todayOnly).available();

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('NOT_ENOUGH_DATA');
  });

  it.each([
    ['no hours', ''],
    ['0 hours', 'hours=0'],
    ['7 hours', 'hours=7'],
    ['fractional hours', 'hours=1.5'],
    ['an unknown source', 'hours=2&sources=coal'],
    ['empty sources', 'hours=2&sources='],
  ])('answers 400 for %s', async (_name, query) => {
    const res = await setup().available(query);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});
