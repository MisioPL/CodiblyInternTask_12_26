import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import type { CarbonClient } from '../../src/modules/energy/carbon.client.js';
import type { ChargersRepository } from '../../src/modules/chargers/chargers.repository.js';
import { AccountsService } from '../../src/modules/accounts/accounts.service.js';
import { ANONYMOUS_DAYS, createSessionToken } from '../../src/modules/accounts/session.js';
import type { AccountsRepository, AccountRecord } from '../../src/modules/accounts/accounts.repository.js';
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
  findByUser: async () => ({ records: [], total: 0 }),
  findPlanParts: async () => [],
  findOverlapping: async () => [],
  findByCharger: async () => [],
  findOwned: async () => null,
  deleteOwned: async () => false,
};

export const TEST_SESSION_SECRET = 'test-secret-test-secret-test-secret-0123456789';

// Accounts kept in memory, enforcing the same two unique rules as the table.
export function memoryAccounts(): AccountsRepository {
  const accounts: AccountRecord[] = [];
  return {
    create: async (account) => {
      if (accounts.some((item) => item.login === account.login || item.userId === account.userId)) {
        throw Object.assign(new Error('unique'), {
          meta: { driverAdapterError: { cause: { originalCode: '23505' } } },
        });
      }
      accounts.push(account);
      return account;
    },
    findByLogin: async (login) => accounts.find((item) => item.login === login) ?? null,
    findByUserId: async (userId) => accounts.find((item) => item.userId === userId) ?? null,
  };
}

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
  authRateLimit?: number;
  anonymousRateLimit?: number;
  logRequest?: (line: string) => void;
  accounts?: AccountsRepository;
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
      AUTH_RATE_LIMIT_PER_MINUTE: options.authRateLimit ?? 1000,
      ANONYMOUS_RATE_LIMIT_PER_MINUTE: options.anonymousRateLimit ?? 1000,
      SESSION_SECRET: TEST_SESSION_SECRET,
    },
    {
      energyService,
      windowsService,
      availabilityService,
      plansService,
      chargersService,
      reservationsService,
      accountsService: new AccountsService(options.accounts ?? memoryAccounts(), TEST_SESSION_SECRET, now),
      now,
      ...(options.logRequest && { logRequest: options.logRequest }),
    },
  );
}

// The Authorization header of an anonymous browser (or an account) whose owner id is `userId`.
export const bearer = (userId: string): string =>
  `Bearer ${createSessionToken(userId, TEST_SESSION_SECRET, DEFAULT_NOW(), ANONYMOUS_DAYS)}`;
