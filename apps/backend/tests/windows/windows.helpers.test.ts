import { describe, expect, it } from 'vitest';
import {
  ceilToSlot,
  contextAround,
  findBestWindow,
  findTiedWindows,
  findWorstWindow,
  windowStartingAt,
} from '../../src/modules/windows/windows.helpers.js';
import { makeSlot, makeSlots } from '../helpers/slots.js';

const wind = (values: number[]) => (index: number) => ({ wind: values[index] ?? 0 });

describe('findBestWindow', () => {
  it('picks the window with the highest average share', () => {
    // 1 hour = 2 slots; the best pair is 60 + 80.
    const slots = makeSlots('2026-12-04T00:00:00Z', 6, wind([10, 20, 60, 80, 30, 10]));

    const window = findBestWindow(slots, 1);

    expect(window?.start.toISOString()).toBe('2026-12-04T01:00:00.000Z');
    expect(window?.end.toISOString()).toBe('2026-12-04T02:00:00.000Z');
    expect(window?.cleanShare).toBe(70);
  });

  it('uses hours * 2 consecutive slots', () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 10, wind([0, 0, 40, 40, 40, 40, 40, 40, 0, 0]));

    const window = findBestWindow(slots, 3);

    expect(window?.start.toISOString()).toBe('2026-12-04T01:00:00.000Z');
    expect(window?.end.toISOString()).toBe('2026-12-04T04:00:00.000Z');
    expect(window?.cleanShare).toBe(40);
  });

  it('finds a window that crosses midnight', () => {
    const slots = makeSlots('2026-12-04T22:00:00Z', 8, wind([0, 0, 0, 50, 50, 0, 0, 0]));

    const window = findBestWindow(slots, 1);

    expect(window?.start.toISOString()).toBe('2026-12-04T23:30:00.000Z');
    expect(window?.end.toISOString()).toBe('2026-12-05T00:30:00.000Z');
    expect(window?.cleanShare).toBe(50);
  });

  it('never builds a window across a gap in the data', () => {
    // 01:00 is missing. A naive window over 00:30 + 01:30 would score (10 + 100) / 2 = 55.
    const slots = [
      makeSlot('2026-12-04T00:00:00Z', { wind: 10 }),
      makeSlot('2026-12-04T00:30:00Z', { wind: 10 }),
      makeSlot('2026-12-04T01:30:00Z', { wind: 100 }),
      makeSlot('2026-12-04T02:00:00Z', { wind: 0 }),
    ];

    const window = findBestWindow(slots, 1);

    expect(window?.start.toISOString()).toBe('2026-12-04T01:30:00.000Z');
    expect(window?.cleanShare).toBe(50);
  });

  it('returns null when every run of consecutive slots is too short', () => {
    const slots = [
      makeSlot('2026-12-04T00:00:00Z', { wind: 50 }),
      makeSlot('2026-12-04T01:00:00Z', { wind: 50 }),
      makeSlot('2026-12-04T02:00:00Z', { wind: 50 }),
    ];

    expect(findBestWindow(slots, 1)).toBeNull();
  });

  it('returns null when there are fewer slots than the window needs', () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 5);

    expect(findBestWindow(slots, 3)).toBeNull();
  });

  it('returns null for no data at all', () => {
    expect(findBestWindow([], 1)).toBeNull();
  });

  it('accepts a window that uses all the data exactly', () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 2, wind([20, 40]));

    expect(findBestWindow(slots, 1)?.cleanShare).toBe(30);
  });

  it('keeps the earlier window on a tie', () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 8, wind([30, 30, 10, 10, 30, 30, 10, 10]));

    const window = findBestWindow(slots, 1);

    expect(window?.start.toISOString()).toBe('2026-12-04T00:00:00.000Z');
  });

  it('keeps the earliest window on ties with fractional percentages', () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 200, () => ({ wind: 0.1 }));

    const window = findBestWindow(slots, 6);

    expect(window?.start.toISOString()).toBe('2026-12-04T00:00:00.000Z');
    expect(window?.cleanShare).toBe(0.1);
  });

  it('handles unsorted input', () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 4, wind([10, 10, 80, 80])).reverse();

    const window = findBestWindow(slots, 1);

    expect(window?.start.toISOString()).toBe('2026-12-04T01:00:00.000Z');
  });

  it('rounds the average to two decimals', () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 6, () => ({ wind: 10 }));
    slots[5] = makeSlot('2026-12-04T02:30:00Z', { wind: 11 });

    const window = findBestWindow(slots, 3);

    expect(window?.cleanShare).toBe(10.17);
  });

  describe('selected sources', () => {
    const slots = [
      ...makeSlots('2026-12-04T00:00:00Z', 2, () => ({ wind: 50, solar: 0 })),
      ...makeSlots('2026-12-04T01:00:00Z', 2, () => ({ wind: 0, solar: 80 })),
    ];

    it('counts all clean sources by default', () => {
      expect(findBestWindow(slots, 1)?.start.toISOString()).toBe('2026-12-04T01:00:00.000Z');
    });

    it('counts only the selected sources', () => {
      const window = findBestWindow(slots, 1, ['wind']);

      expect(window?.start.toISOString()).toBe('2026-12-04T00:00:00.000Z');
      expect(window?.cleanShare).toBe(50);
    });

    it('sums several selected sources', () => {
      const mixed = makeSlots('2026-12-04T00:00:00Z', 2, () => ({ wind: 20, solar: 15 }));

      expect(findBestWindow(mixed, 1, ['wind', 'solar'])?.cleanShare).toBe(35);
    });

    it('does not count non-clean fuels', () => {
      const dirty = makeSlots('2026-12-04T00:00:00Z', 2, () => ({ gas: 90, coal: 10, wind: 5 }));

      expect(findBestWindow(dirty, 1)?.cleanShare).toBe(5);
    });
  });
});

describe('findWorstWindow', () => {
  it('picks the window with the lowest average share', () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 6, wind([50, 40, 5, 5, 60, 70]));

    const window = findWorstWindow(slots, 1);

    expect(window?.start.toISOString()).toBe('2026-12-04T01:00:00.000Z');
    expect(window?.cleanShare).toBe(5);
  });

  it('keeps the earlier window on a tie', () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 6, wind([5, 5, 50, 50, 5, 5]));

    expect(findWorstWindow(slots, 1)?.start.toISOString()).toBe('2026-12-04T00:00:00.000Z');
  });

  it('skips windows with gaps', () => {
    const slots = [
      makeSlot('2026-12-04T00:00:00Z', { wind: 50 }),
      makeSlot('2026-12-04T00:30:00Z', { wind: 50 }),
      makeSlot('2026-12-04T02:00:00Z', { wind: 0 }),
      makeSlot('2026-12-04T03:00:00Z', { wind: 0 }),
    ];

    expect(findWorstWindow(slots, 1)?.start.toISOString()).toBe('2026-12-04T00:00:00.000Z');
  });

  it('returns null when there is not enough data', () => {
    expect(findWorstWindow(makeSlots('2026-12-04T00:00:00Z', 1), 1)).toBeNull();
  });
});

describe('windowStartingAt', () => {
  const slots = makeSlots('2026-12-04T00:00:00Z', 6, wind([10, 20, 30, 40, 50, 60]));

  it('averages the slots starting exactly at the given time', () => {
    const window = windowStartingAt(slots, new Date('2026-12-04T00:30:00Z'), 1);

    expect(window?.start.toISOString()).toBe('2026-12-04T00:30:00.000Z');
    expect(window?.end.toISOString()).toBe('2026-12-04T01:30:00.000Z');
    expect(window?.cleanShare).toBe(25);
  });

  it('returns null when the start is not covered by the data', () => {
    expect(windowStartingAt(slots, new Date('2026-12-03T23:00:00Z'), 1)).toBeNull();
  });

  it('returns null when the window runs past the end of the data', () => {
    expect(windowStartingAt(slots, new Date('2026-12-04T02:30:00Z'), 1)).toBeNull();
  });

  it('returns null when a slot inside the window is missing', () => {
    const gapped = slots.filter((slot) => slot.from.toISOString() !== '2026-12-04T01:00:00.000Z');

    expect(windowStartingAt(gapped, new Date('2026-12-04T00:30:00Z'), 1)).toBeNull();
  });

  it('respects the selected sources', () => {
    const mixed = makeSlots('2026-12-04T00:00:00Z', 2, () => ({ wind: 10, solar: 30 }));

    expect(windowStartingAt(mixed, new Date('2026-12-04T00:00:00Z'), 1, ['solar'])?.cleanShare).toBe(
      30,
    );
  });
});

describe('contextAround', () => {
  const slots = makeSlots('2026-12-04T00:00:00Z', 96, (index) => ({ wind: index }));
  const window = findBestWindow(
    makeSlots('2026-12-04T12:00:00Z', 2, () => ({ wind: 100 })),
    1,
  )!;

  it('returns the slots from 6 hours before the window to 6 hours after it', () => {
    const context = contextAround(slots, window);

    expect(context[0]?.from).toBe('2026-12-04T06:00:00.000Z');
    expect(context.at(-1)?.from).toBe('2026-12-04T18:30:00.000Z');
    expect(context).toHaveLength(26);
  });

  it('is sorted by time', () => {
    const context = contextAround([...slots].reverse(), window);

    const times = context.map((slot) => slot.from);
    expect(times).toEqual([...times].sort());
  });

  it('reports the share of the selected sources for every slot', () => {
    const mixed = makeSlots('2026-12-04T10:00:00Z', 4, () => ({ wind: 20, solar: 5, gas: 70 }));

    const all = contextAround(mixed, window);
    const windOnly = contextAround(mixed, window, ['wind']);

    expect(all.every((slot) => slot.cleanShare === 25)).toBe(true);
    expect(windOnly.every((slot) => slot.cleanShare === 20)).toBe(true);
  });

  it('simply omits slots that are missing from the data', () => {
    const gapped = slots.filter((slot) => slot.from.toISOString() !== '2026-12-04T10:00:00.000Z');

    const context = contextAround(gapped, window);

    expect(context).toHaveLength(25);
    expect(context.some((slot) => slot.from === '2026-12-04T10:00:00.000Z')).toBe(false);
  });

  it('returns what is available when the data does not reach 6 hours around the window', () => {
    const short = makeSlots('2026-12-04T11:00:00Z', 4, () => ({ wind: 10 }));

    expect(contextAround(short, window)).toHaveLength(4);
  });
});

describe('ceilToSlot', () => {
  it.each([
    ['2026-12-04T10:00:00.000Z', '2026-12-04T10:00:00.000Z'],
    ['2026-12-04T10:00:00.001Z', '2026-12-04T10:30:00.000Z'],
    ['2026-12-04T10:01:00.000Z', '2026-12-04T10:30:00.000Z'],
    ['2026-12-04T10:29:59.000Z', '2026-12-04T10:30:00.000Z'],
    ['2026-12-04T10:30:00.000Z', '2026-12-04T10:30:00.000Z'],
    ['2026-12-04T23:45:00.000Z', '2026-12-05T00:00:00.000Z'],
  ])('rounds %s up to %s', (input, expected) => {
    expect(ceilToSlot(new Date(input)).toISOString()).toBe(expected);
  });
});

describe('findTiedWindows', () => {
  const starts = (windows: { start: Date }[]) => windows.map((window) => window.start.toISOString());

  it('lists the other windows that score exactly like the best one, earliest first', () => {
    // 1 hour = 2 slots: pairs at 0, 3 and 6 all add up to 100 (the best one is the first).
    const slots = makeSlots('2026-12-04T00:00:00Z', 8, wind([50, 50, 0, 50, 50, 0, 50, 50]));
    const best = findBestWindow(slots, 1)!;

    const ties = findTiedWindows(slots, 1, ['wind'], best, 5);

    expect(starts([best])).toEqual(['2026-12-04T00:00:00.000Z']);
    expect(starts(ties)).toEqual(['2026-12-04T01:30:00.000Z', '2026-12-04T03:00:00.000Z']);
    expect(ties.every((window) => window.cleanShare === best.cleanShare)).toBe(true);
  });

  it('is empty when the best window is the only one', () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 6, wind([10, 20, 60, 80, 30, 10]));

    expect(findTiedWindows(slots, 1, ['wind'], findBestWindow(slots, 1)!, 5)).toEqual([]);
  });

  it('counts overlapping neighbours of a flat stretch as ties and stops at the limit', () => {
    const slots = makeSlots('2026-12-04T00:00:00Z', 10, wind(Array(10).fill(40)));
    const best = findBestWindow(slots, 1)!;

    expect(findTiedWindows(slots, 1, ['wind'], best, 3)).toHaveLength(3);
  });

  it('does not join windows across a gap in the data', () => {
    const slots = [
      ...makeSlots('2026-12-04T00:00:00Z', 3, wind([0, 0, 50])),
      ...makeSlots('2026-12-04T03:00:00Z', 3, wind([50, 0, 0])),
    ];
    const best = findBestWindow(slots, 1)!;

    // The pair 50 + 50 would only exist across the gap, so it is not a window at all.
    expect(best.cleanShare).toBe(25);
    expect(findTiedWindows(slots, 1, ['wind'], best, 5).length).toBe(1);
  });
});
