import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import type { CarbonClient } from '../../src/modules/energy/carbon.client.js';
import type { ChargersRepository } from '../../src/modules/chargers/chargers.repository.js';
import { ChargersService } from '../../src/modules/chargers/chargers.service.js';
import type { ReservationsRepository } from '../../src/modules/reservations/reservations.repository.js';
import { ReservationsService } from '../../src/modules/reservations/reservations.service.js';
import { EnergyService, type Forecast } from '../../src/modules/energy/energy.service.js';
import { PlansService } from '../../src/modules/plans/plans.service.js';
import { AvailabilityService } from '../../src/modules/windows/windows.availability.service.js';
import { WindowsService } from '../../src/modules/windows/windows.service.js';
import { MemoryCacheStore } from '../../src/shared/cache/CacheStore.js';
import { SingleFlightCache } from '../../src/shared/cache/SingleFlightCache.js';

const unusedReservations: ReservationsRepository = {
  create: async () => {
    throw new Error('reservations repository not provided');
  },
  createPlan: async () => {
    throw new Error('reservations repository not provided');
  },
  findByUser: async () => [],
  findOverlapping: async () => [],
  findByCharger: async () => [],
  deleteOwned: async () => false,
};

export type FetchGeneration = CarbonClient['fetchGeneration'];

export const DEFAULT_NOW = () => new Date('2026-12-03T10:00:00Z');

export interface BuildAppOptions {
  // Put the forecast cache in front of the provider (off by default).
  cache?: boolean;
  rateLimit?: number;
  trustProxy?: number;
  chargers?: ChargersRepository;
  reservations?: ReservationsRepository;
  reservationRateLimit?: number;
}

export function buildApp(
  fetchGeneration: FetchGeneration = async () => [],
  now: () => Date = DEFAULT_NOW,
  options: BuildAppOptions = {},
): Express {
  const cache = options.cache ? new SingleFlightCache<Forecast>(new MemoryCacheStore(now)) : undefined;
  const energyService = new EnergyService({ fetchGeneration }, now, cache);
  const windowsService = new WindowsService(energyService, now);
  const chargersRepository = options.chargers ?? { findAll: async () => [] };
  const chargersService = new ChargersService(chargersRepository);
  const reservationsRepository = options.reservations ?? unusedReservations;
  const reservationsService = new ReservationsService(reservationsRepository, chargersRepository, now);
  const availabilityService = new AvailabilityService(
    energyService,
    chargersRepository,
    reservationsRepository,
    now,
  );
  const plansService = new PlansService(energyService, chargersRepository, reservationsRepository, now);
  return createApp(
    {
      CORS_ORIGIN: 'http://localhost:5173',
      TRUST_PROXY: options.trustProxy ?? 0,
      RATE_LIMIT_PER_MINUTE: options.rateLimit ?? 1000,
      RESERVATION_RATE_LIMIT_PER_MINUTE: options.reservationRateLimit ?? 1000,
    },
    {
      energyService,
      windowsService,
      availabilityService,
      plansService,
      chargersService,
      reservationsService,
    },
  );
}
