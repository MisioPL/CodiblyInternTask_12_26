import { describe, expect, it } from 'vitest';
import { mapGenerationResponse } from '../../src/modules/energy/carbon.mapper.js';
import { IntegrationError } from '../../src/shared/errors/IntegrationError.js';
import { apiSlot } from '../helpers/slots.js';

const validSlot = apiSlot('2026-12-03T00:00Z', '2026-12-03T00:30Z', { wind: 12.5, gas: 40 });

describe('mapGenerationResponse', () => {
  it('maps a valid payload to slots', () => {
    const [slot] = mapGenerationResponse({ data: [validSlot] });

    expect(slot!.from.toISOString()).toBe('2026-12-03T00:00:00.000Z');
    expect(slot!.fuels.wind).toBe(12.5);
    expect(slot!.fuels.gas).toBe(40);
    expect(slot!.fuels.coal).toBe(0);
  });

  it('accepts an empty data array', () => {
    expect(mapGenerationResponse({ data: [] })).toEqual([]);
  });

  it.each([
    ['null payload', null],
    ['a string', 'oops'],
    ['missing data key', {}],
    ['data that is not an array', { data: 'x' }],
  ])('rejects %s', (_name, payload) => {
    expect(() => mapGenerationResponse(payload)).toThrow(IntegrationError);
  });

  it('rejects a slot with an invalid timestamp', () => {
    const payload = { data: [{ ...validSlot, from: 'yesterday-ish' }] };

    expect(() => mapGenerationResponse(payload)).toThrow(IntegrationError);
  });

  it('rejects a slot with a missing fuel', () => {
    const payload = {
      data: [{ ...validSlot, generationmix: validSlot.generationmix.slice(1) }],
    };

    expect(() => mapGenerationResponse(payload)).toThrow(IntegrationError);
  });

  it('rejects a slot with a duplicated fuel', () => {
    const [first, ...rest] = validSlot.generationmix;
    const payload = { data: [{ ...validSlot, generationmix: [first, first, ...rest.slice(1)] }] };

    expect(() => mapGenerationResponse(payload)).toThrow(IntegrationError);
  });

  it('rejects an unknown fuel', () => {
    const [, ...rest] = validSlot.generationmix;
    const payload = {
      data: [{ ...validSlot, generationmix: [{ fuel: 'fusion', perc: 1 }, ...rest] }],
    };

    expect(() => mapGenerationResponse(payload)).toThrow(IntegrationError);
  });

  it.each([-1, 101])('rejects a percentage of %s', (value) => {
    const [first, ...rest] = validSlot.generationmix;
    const payload = {
      data: [{ ...validSlot, generationmix: [{ ...first, perc: value }, ...rest] }],
    };

    expect(() => mapGenerationResponse(payload)).toThrow(IntegrationError);
  });

  describe('damaged slots', () => {
    const good = apiSlot('2026-12-03T00:30Z', '2026-12-03T01:00Z', { wind: 7 });
    const [first, ...rest] = validSlot.generationmix;

    it.each([
      ['an invalid timestamp', { ...validSlot, from: 'yesterday-ish' }],
      ['a missing fuel', { ...validSlot, generationmix: rest }],
      ['a duplicated fuel', { ...validSlot, generationmix: [first, first, ...rest.slice(1)] }],
      ['a share below 0', { ...validSlot, generationmix: [{ ...first, perc: -1 }, ...rest] }],
      ['a share above 100', { ...validSlot, generationmix: [{ ...first, perc: 101 }, ...rest] }],
      ['no mix at all', { from: validSlot.from, to: validSlot.to }],
      ['not an object', 'oops'],
    ])('leaves out a slot with %s and keeps the others', (_name, damaged) => {
      const slots = mapGenerationResponse({ data: [damaged, good] });

      expect(slots).toHaveLength(1);
      expect(slots[0]!.from.toISOString()).toBe('2026-12-03T00:30:00.000Z');
      expect(slots[0]!.fuels.wind).toBe(7);
    });

    it('is an error when not a single slot is usable', () => {
      const payload = {
        data: [
          { ...validSlot, from: 'x' },
          { ...validSlot, generationmix: rest },
        ],
      };

      expect(() => mapGenerationResponse(payload)).toThrow(IntegrationError);
    });
  });

  describe('the half-hour grid', () => {
    const slotAt = (from: string, wind: number) => apiSlot(from, from, { wind });

    it('keeps the first slot when two have the same start', () => {
      const slots = mapGenerationResponse({
        data: [
          slotAt('2026-12-03T00:00Z', 10),
          slotAt('2026-12-03T00:00Z', 90),
          slotAt('2026-12-03T00:30Z', 20),
        ],
      });

      expect(slots.map((slot) => [slot.from.toISOString(), slot.fuels.wind])).toEqual([
        ['2026-12-03T00:00:00.000Z', 10],
        ['2026-12-03T00:30:00.000Z', 20],
      ]);
    });

    it('treats the same instant written in two ways as one slot', () => {
      const slots = mapGenerationResponse({
        data: [slotAt('2026-12-03T00:00Z', 10), slotAt('2026-12-03T01:00:00+01:00', 90)],
      });

      expect(slots).toHaveLength(1);
      expect(slots[0]!.fuels.wind).toBe(10);
    });

    it.each(['2026-12-03T00:15Z', '2026-12-03T00:45Z', '2026-12-03T00:00:30Z', '2026-12-03T00:00:00.500Z'])(
      'leaves out a slot that starts off the grid (%s)',
      (from) => {
        const slots = mapGenerationResponse({ data: [slotAt(from, 5), slotAt('2026-12-03T00:30Z', 7)] });

        expect(slots.map((slot) => slot.from.toISOString())).toEqual(['2026-12-03T00:30:00.000Z']);
      },
    );

    it('is an error when every slot is off the grid or repeated', () => {
      expect(() => mapGenerationResponse({ data: [slotAt('2026-12-03T00:10Z', 5)] })).toThrow(
        IntegrationError,
      );
    });

    it('accepts the first slot of a day in summer time', () => {
      const slots = mapGenerationResponse({ data: [slotAt('2026-06-30T23:00Z', 5)] });

      expect(slots).toHaveLength(1);
    });
  });

  it('rounds every share to one decimal place, once, where the data comes in', () => {
    const [slot] = mapGenerationResponse({
      data: [apiSlot('2026-12-03T00:00Z', '2026-12-03T00:30Z', { wind: 12.34, gas: 40.06, coal: 0.04 })],
    });

    expect(slot!.fuels.wind).toBe(12.3);
    expect(slot!.fuels.gas).toBe(40.1);
    expect(slot!.fuels.coal).toBe(0);
  });

  it('ignores a fuel it does not know, as long as the known ones are all there', () => {
    const payload = {
      data: [{ ...validSlot, generationmix: [...validSlot.generationmix, { fuel: 'fusion', perc: 3 }] }],
    };

    const [slot] = mapGenerationResponse(payload);

    expect(slot!.fuels.wind).toBe(12.5);
    expect(Object.keys(slot!.fuels)).not.toContain('fusion');
  });

  it('does not need the end of the slot', () => {
    const withoutEnd = { from: validSlot.from, generationmix: validSlot.generationmix };

    expect(mapGenerationResponse({ data: [withoutEnd] })).toHaveLength(1);
  });
});
