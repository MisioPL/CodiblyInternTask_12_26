import { describe, expect, it } from 'vitest';
import { buildPlanPath } from '../src/api/chargingPlan';

const ALL = ['wind', 'solar', 'hydro', 'nuclear', 'biomass'] as const;

describe('buildPlanPath', () => {
  it('sends the hours and the number of parts, and no sources when every one is selected', () => {
    expect(buildPlanPath({ hours: 3, sources: [...ALL], readyBy: null, maxParts: 3 })).toBe(
      '/api/charging-plan?hours=3&maxParts=3',
    );
  });

  it('adds the selected sources as a comma separated list', () => {
    expect(buildPlanPath({ hours: 2, sources: ['wind', 'solar'], readyBy: null, maxParts: 2 })).toBe(
      '/api/charging-plan?hours=2&maxParts=2&sources=wind%2Csolar',
    );
  });

  it('adds the moment the car has to be ready by', () => {
    expect(
      buildPlanPath({
        hours: 4,
        sources: [...ALL],
        readyBy: '2026-12-06T07:00:00.000Z',
        maxParts: 3,
      }),
    ).toBe('/api/charging-plan?hours=4&maxParts=3&readyBy=2026-12-06T07%3A00%3A00.000Z');
  });
});
