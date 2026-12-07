import { describe, expect, it, vi } from 'vitest';
import { computeDataVersion } from '../../src/modules/energy/energy.dataVersion.js';
import type { Forecast } from '../../src/modules/energy/energy.service.js';
import { WindowsService } from '../../src/modules/windows/windows.service.js';
import { DomainError } from '../../src/shared/errors/DomainError.js';
import { IntegrationError } from '../../src/shared/errors/IntegrationError.js';
import type { UkDate } from '../../src/shared/time.js';
import { makeSlot, makeSlots } from '../helpers/slots.js';

const WINTER_DATES = ['2026-12-03', '2026-12-04', '2026-12-05'] as UkDate[];
const NOW = () => new Date('2026-12-03T10:00:00Z');
const ALL = ['biomass', 'nuclear', 'hydro', 'wind', 'solar'] as const;

function serviceWith(data: Pick<Forecast, 'dates' | 'slots'>, now = NOW) {
  const forecast: Forecast = {
    ...data,
    dataVersion: computeDataVersion(data.dates, data.slots),
    validUntil: new Date('2026-12-03T10:31:00Z'),
  };
  return new WindowsService({ getForecast: async () => forecast }, now);
}

function threeDays(build: (index: number) => { wind?: number }) {
  return makeSlots('2026-12-03T00:00:00Z', 144, build);
}

describe('WindowsService.findBestWindow', () => {
  it('returns the best window with its share, hours and sources', async () => {
    // Day 2 (tomorrow) starts at index 48.
    const slots = threeDays((index) => ({ wind: index >= 60 && index < 64 ? 80 : 20 }));

    const result = await serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(2, [...ALL]);

    expect(result).toMatchObject({
      start: '2026-12-04T06:00:00.000Z',
      end: '2026-12-04T08:00:00.000Z',
      cleanShare: 80,
      hours: 2,
      sources: ALL,
    });
  });

  it('searches today from the start of the search on, when today is much cleaner', async () => {
    const slots = threeDays((index) => ({ wind: index < 48 ? 95 : 20 }));

    const result = await serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(1, [...ALL]);

    // Now is 10:00, which is slot 20: that is where the cleanest stretch of today begins.
    expect(result.cleanShare).toBe(95);
    expect(result.start).toBe('2026-12-03T10:00:00.000Z');
  });

  it('does not use the part of today that has passed, even if it is much cleaner', async () => {
    const slots = threeDays((index) => ({ wind: index < 20 ? 95 : 20 }));

    const result = await serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(1, [...ALL]);

    expect(result.cleanShare).toBe(20);
    expect(result.start >= '2026-12-03T10:00:00.000Z').toBe(true);
  });

  it('can span tomorrow into the day after tomorrow', async () => {
    const slots = threeDays((index) => ({ wind: index >= 94 && index < 98 ? 90 : 10 }));

    const result = await serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(2, [...ALL]);

    expect(result.start).toBe('2026-12-04T23:00:00.000Z');
    expect(result.end).toBe('2026-12-05T01:00:00.000Z');
  });

  it('reports the worst window within the same search range', async () => {
    const slots = threeDays((index) => {
      if (index >= 100 && index < 104) return { wind: 90 };
      if (index >= 72 && index < 76) return { wind: 0 };
      return { wind: 30 };
    });

    const result = await serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(2, [...ALL]);

    expect(result.comparison.worst).toEqual({
      start: '2026-12-04T12:00:00.000Z',
      end: '2026-12-04T14:00:00.000Z',
      cleanShare: 0,
    });
  });

  it('compares with charging that starts at the next half hour from now', async () => {
    const slots = threeDays((index) => ({ wind: index === 21 ? 100 : 30 }));
    const now = () => new Date('2026-12-03T10:10:00Z');

    const result = await serviceWith({ dates: WINTER_DATES, slots }, now).findBestWindow(1, [...ALL]);

    // Next boundary after 10:10 is 10:30 (slot index 21): (100 + 30) / 2.
    expect(result.comparison.fromNow).toEqual({
      start: '2026-12-03T10:30:00.000Z',
      end: '2026-12-03T11:30:00.000Z',
      cleanShare: 65,
    });
  });

  it('returns fromNow as null when there is no data covering the start now', async () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 96, () => ({ wind: 40 }));

    const result = await serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(1, [...ALL]);

    expect(result.comparison.fromNow).toBeNull();
  });

  it('includes the chart context around the best window', async () => {
    const slots = threeDays((index) => ({ wind: index === 70 || index === 71 ? 90 : 10 }));

    const result = await serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(1, [...ALL]);

    expect(result.start).toBe('2026-12-04T11:00:00.000Z');
    expect(result.context[0]?.from).toBe('2026-12-04T05:00:00.000Z');
    expect(result.context.at(-1)?.from).toBe('2026-12-04T17:30:00.000Z');
  });

  it('uses only the selected sources for the search and the context', async () => {
    const slots = [
      ...makeSlots('2026-12-03T00:00:00Z', 48),
      ...makeSlots('2026-12-04T00:00:00Z', 96, (index) =>
        index < 48 ? { wind: 10, solar: 70 } : { wind: 60, solar: 0 },
      ),
    ];

    const result = await serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(1, ['wind']);

    expect(result.start).toBe('2026-12-05T00:00:00.000Z');
    expect(result.cleanShare).toBe(60);
    expect(result.sources).toEqual(['wind']);
  });

  it('reports a complete search range when tomorrow and the day after are full', async () => {
    const slots = threeDays(() => ({ wind: 40 }));

    const result = await serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(1, [...ALL]);

    expect(result.searchRange).toEqual({ until: '2026-12-06T00:00:00.000Z', complete: true });
  });

  it('reports where the data ends when the day after tomorrow is cut short', async () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 54, () => ({ wind: 40 }));

    const result = await serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(1, [...ALL]);

    expect(result.searchRange).toEqual({ until: '2026-12-05T03:00:00.000Z', complete: false });
  });

  it('treats a short clock-change day as complete when it has 46 slots', async () => {
    const dates = ['2026-03-28', '2026-03-29', '2026-03-30'] as UkDate[];
    // From the start of the search (10:00 on the 28th) to the end of the 30th: 28 slots, the 46 of the
    // short day and the 48 of the last one.
    const slots = makeSlots('2026-03-28T10:00:00Z', 122, () => ({ wind: 40 }));

    const result = await serviceWith({ dates, slots }, () => new Date('2026-03-28T10:00:00Z')).findBestWindow(
      1,
      [...ALL],
    );

    expect(result.searchRange.complete).toBe(true);
  });

  it('reports an incomplete range when a day in the middle has a hole', async () => {
    const slots = [
      ...makeSlots('2026-12-04T00:00:00Z', 20, () => ({ wind: 40 })),
      ...makeSlots('2026-12-04T12:00:00Z', 84, () => ({ wind: 40 })),
    ];

    const result = await serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(1, [...ALL]);

    expect(result.searchRange.complete).toBe(false);
  });

  it('throws NOT_ENOUGH_DATA when the slots from the start of the search are too few', async () => {
    // Before 10:00, and one slot after it: not the two in a row that an hour needs.
    const slots = [...makeSlots('2026-12-03T00:00:00Z', 20), makeSlot('2026-12-04T00:00:00Z', { wind: 50 })];

    const error = await serviceWith({ dates: WINTER_DATES, slots })
      .findBestWindow(1, [...ALL])
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('NOT_ENOUGH_DATA');
  });

  it('throws NOT_ENOUGH_DATA when the forecast ends before the search starts', async () => {
    const slots = makeSlots('2026-12-03T00:00:00Z', 20, () => ({ wind: 50 }));

    await expect(
      serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(1, [...ALL]),
    ).rejects.toMatchObject({ code: 'NOT_ENOUGH_DATA' });
  });

  it('throws NOT_ENOUGH_DATA for a window longer than the available run', async () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 4, () => ({ wind: 50 }));

    await expect(
      serviceWith({ dates: WINTER_DATES, slots }).findBestWindow(3, [...ALL]),
    ).rejects.toMatchObject({ code: 'NOT_ENOUGH_DATA' });
  });

  it('searches by instant, not by UK date, in summer', async () => {
    // 23:30 UTC on 1 July is 00:30 BST on 2 July. The range is cut by the start of the search only.
    const summer = ['2026-07-01', '2026-07-02', '2026-07-03'] as UkDate[];
    const slots = [
      makeSlot('2026-07-01T22:00:00Z', { wind: 99 }),
      makeSlot('2026-07-01T22:30:00Z', { wind: 99 }),
      makeSlot('2026-07-01T23:00:00Z', { wind: 40 }),
      makeSlot('2026-07-01T23:30:00Z', { wind: 40 }),
    ];

    const result = await serviceWith(
      { dates: summer, slots },
      () => new Date('2026-07-01T10:00:00Z'),
    ).findBestWindow(1, [...ALL]);

    expect(result.start).toBe('2026-07-01T22:00:00.000Z');
    expect(result.cleanShare).toBe(99);
  });

  it('propagates upstream failures', async () => {
    const service = new WindowsService(
      { getForecast: vi.fn().mockRejectedValue(new IntegrationError('down')) },
      NOW,
    );

    await expect(service.findBestWindow(1, [...ALL])).rejects.toBeInstanceOf(IntegrationError);
  });
});
