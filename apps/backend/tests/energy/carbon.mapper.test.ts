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
});
