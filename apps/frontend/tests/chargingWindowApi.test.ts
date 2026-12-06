import { describe, expect, it } from 'vitest';
import { buildAvailablePath, buildWindowPath } from '../src/api/chargingWindow';

describe('buildWindowPath', () => {
  it('sends only the hours when every clean source is selected', () => {
    const path = buildWindowPath({
      hours: 3,
      sources: ['wind', 'solar', 'hydro', 'nuclear', 'biomass'],
    });

    expect(path).toBe('/api/charging-window?hours=3');
  });

  it('adds the selected sources as a comma separated list', () => {
    const path = buildWindowPath({ hours: 2, sources: ['wind', 'solar'] });

    expect(path).toBe('/api/charging-window?hours=2&sources=wind%2Csolar');
  });

  it('supports a single source', () => {
    expect(buildWindowPath({ hours: 6, sources: ['hydro'] })).toBe(
      '/api/charging-window?hours=6&sources=hydro',
    );
  });
});

describe('buildAvailablePath', () => {
  it('uses the availability endpoint with the same parameters', () => {
    expect(buildAvailablePath({ hours: 3, sources: ['wind', 'solar', 'hydro', 'nuclear', 'biomass'] })).toBe(
      '/api/charging-window/available?hours=3',
    );
    expect(buildAvailablePath({ hours: 2, sources: ['wind', 'solar'] })).toBe(
      '/api/charging-window/available?hours=2&sources=wind%2Csolar',
    );
  });
});
