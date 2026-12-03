import { describe, expect, it } from 'vitest';
import { buildEnergyMix, countSlotsInDay } from '../../src/modules/energy/energy.helpers.js';
import type { UkDate } from '../../src/shared/time.js';
import { makeSlot, makeSlots } from '../helpers/slots.js';

const date = (value: string) => value as UkDate;
const perc = (mix: { fuel: string; perc: number }[], fuel: string) =>
  mix.find((entry) => entry.fuel === fuel)?.perc;

describe('countSlotsInDay', () => {
  it('is 48 on a regular day', () => {
    expect(countSlotsInDay(date('2026-12-03'))).toBe(48);
  });

  it('is 46 when clocks go forward', () => {
    expect(countSlotsInDay(date('2026-03-29'))).toBe(46);
  });

  it('is 50 when clocks go back', () => {
    expect(countSlotsInDay(date('2026-10-25'))).toBe(50);
  });
});

describe('buildEnergyMix', () => {
  it('averages every fuel over the slots of the day', () => {
    const slots = [
      makeSlot('2026-12-03T00:00:00Z', { wind: 10, gas: 50 }),
      makeSlot('2026-12-03T00:30:00Z', { wind: 30, gas: 30 }),
    ];

    const { days } = buildEnergyMix(slots, [date('2026-12-03')]);

    expect(perc(days[0]!.mix, 'wind')).toBe(20);
    expect(perc(days[0]!.mix, 'gas')).toBe(40);
  });

  it('sums only clean sources into cleanShare', () => {
    const slots = [
      makeSlot('2026-12-03T00:00:00Z', {
        biomass: 5,
        nuclear: 10,
        hydro: 2,
        wind: 20,
        solar: 3,
        gas: 40,
        coal: 5,
        imports: 10,
        other: 5,
      }),
    ];

    const { days } = buildEnergyMix(slots, [date('2026-12-03')]);

    expect(days[0]!.cleanShare).toBe(40);
  });

  it('rounds averages to two decimals', () => {
    const slots = [
      makeSlot('2026-12-03T00:00:00Z', { wind: 10 }),
      makeSlot('2026-12-03T00:30:00Z', { wind: 10 }),
      makeSlot('2026-12-03T01:00:00Z', { wind: 11 }),
    ];

    const { days } = buildEnergyMix(slots, [date('2026-12-03')]);

    expect(perc(days[0]!.mix, 'wind')).toBe(10.33);
  });

  it('assigns slots to days by UK date, not UTC date', () => {
    // 23:30 UTC on 30 June is 00:30 BST on 1 July.
    const slots = [
      makeSlot('2026-06-30T22:30:00Z', { wind: 10 }),
      makeSlot('2026-06-30T23:30:00Z', { wind: 50 }),
    ];

    const { days } = buildEnergyMix(slots, [date('2026-06-30'), date('2026-07-01')]);

    expect(days[0]!.slots).toBe(1);
    expect(perc(days[0]!.mix, 'wind')).toBe(10);
    expect(days[1]!.slots).toBe(1);
    expect(perc(days[1]!.mix, 'wind')).toBe(50);
  });

  it('ignores slots outside the requested days', () => {
    const slots = [
      makeSlot('2026-12-02T23:30:00Z', { wind: 99 }),
      makeSlot('2026-12-03T00:00:00Z', { wind: 10 }),
    ];

    const { days } = buildEnergyMix(slots, [date('2026-12-03')]);

    expect(days[0]!.slots).toBe(1);
    expect(perc(days[0]!.mix, 'wind')).toBe(10);
  });

  it('marks a full day as complete', () => {
    const { days } = buildEnergyMix(makeSlots('2026-12-03T00:00:00Z', 48), [date('2026-12-03')]);

    expect(days[0]).toMatchObject({ slots: 48, expectedSlots: 48, complete: true });
  });

  it('marks a day with missing slots as incomplete and still averages what is there', () => {
    const slots = makeSlots('2026-12-03T00:00:00Z', 45, () => ({ wind: 20 }));

    const { days } = buildEnergyMix(slots, [date('2026-12-03')]);

    expect(days[0]).toMatchObject({ slots: 45, expectedSlots: 48, complete: false });
    expect(perc(days[0]!.mix, 'wind')).toBe(20);
  });

  it('treats 46 slots as complete on the day clocks go forward', () => {
    const { days } = buildEnergyMix(makeSlots('2026-03-29T00:00:00Z', 46), [date('2026-03-29')]);

    expect(days[0]).toMatchObject({ slots: 46, expectedSlots: 46, complete: true });
  });

  it('treats 50 slots as complete on the day clocks go back', () => {
    const { days } = buildEnergyMix(makeSlots('2026-10-24T23:00:00Z', 50), [date('2026-10-25')]);

    expect(days[0]).toMatchObject({ slots: 50, expectedSlots: 50, complete: true });
  });

  it('returns an empty mix and null cleanShare for a day without data', () => {
    const { days, cleanestDate } = buildEnergyMix([], [date('2026-12-03')]);

    expect(days[0]).toMatchObject({ mix: [], cleanShare: null, slots: 0, complete: false });
    expect(cleanestDate).toBeNull();
  });

  it('picks the day with the highest clean share', () => {
    const slots = [
      makeSlot('2026-12-03T00:00:00Z', { wind: 20 }),
      makeSlot('2026-12-04T00:00:00Z', { wind: 60 }),
      makeSlot('2026-12-05T00:00:00Z', { wind: 40 }),
    ];

    const { cleanestDate } = buildEnergyMix(slots, [
      date('2026-12-03'),
      date('2026-12-04'),
      date('2026-12-05'),
    ]);

    expect(cleanestDate).toBe('2026-12-04');
  });

  it('picks the earlier day on a tie', () => {
    const slots = [
      makeSlot('2026-12-03T00:00:00Z', { wind: 30 }),
      makeSlot('2026-12-04T00:00:00Z', { wind: 30 }),
    ];

    const { cleanestDate } = buildEnergyMix(slots, [date('2026-12-03'), date('2026-12-04')]);

    expect(cleanestDate).toBe('2026-12-03');
  });

  it('skips days without data when choosing the cleanest day', () => {
    const slots = [makeSlot('2026-12-04T00:00:00Z', { wind: 10 })];

    const { cleanestDate } = buildEnergyMix(slots, [date('2026-12-03'), date('2026-12-04')]);

    expect(cleanestDate).toBe('2026-12-04');
  });
});
