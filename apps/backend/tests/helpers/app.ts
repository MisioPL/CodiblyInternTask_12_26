import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import type { CarbonClient } from '../../src/modules/energy/carbon.client.js';
import { EnergyService } from '../../src/modules/energy/energy.service.js';
import { WindowsService } from '../../src/modules/windows/windows.service.js';

export type FetchGeneration = CarbonClient['fetchGeneration'];

export const DEFAULT_NOW = () => new Date('2026-12-03T10:00:00Z');

export function buildApp(
  fetchGeneration: FetchGeneration = async () => [],
  now: () => Date = DEFAULT_NOW,
): Express {
  const energyService = new EnergyService({ fetchGeneration }, now);
  const windowsService = new WindowsService(energyService, now);
  return createApp(
    { CORS_ORIGIN: 'http://localhost:5173', TRUST_PROXY: 0, RATE_LIMIT_PER_MINUTE: 1000 },
    { energyService, windowsService },
  );
}
