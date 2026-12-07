// Reads .env into process.env for local runs; it never overrides a variable that is already set (Render).
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPrismaClient } from './db/client.js';
import { AccountsService } from './modules/accounts/accounts.service.js';
import { PrismaAccountsRepository } from './modules/accounts/accounts.repository.js';
import { PrismaChargersRepository } from './modules/chargers/chargers.repository.js';
import { ChargersService } from './modules/chargers/chargers.service.js';
import { PrismaReservationsRepository } from './modules/reservations/reservations.repository.js';
import { ReservationsService } from './modules/reservations/reservations.service.js';
import { CarbonClient } from './modules/energy/carbon.client.js';
import { EnergyService, type Forecast } from './modules/energy/energy.service.js';
import { PlansService } from './modules/plans/plans.service.js';
import { AvailabilityService } from './modules/windows/windows.availability.service.js';
import { WindowsService } from './modules/windows/windows.service.js';
import { MemoryCacheStore } from './shared/cache/CacheStore.js';
import { SingleFlightCache } from './shared/cache/SingleFlightCache.js';
import { logger } from './shared/logger.js';

export function startServer(): void {
  const config = loadConfig();
  const prisma = createPrismaClient(config.DATABASE_URL);
  const forecastCache = new SingleFlightCache<Forecast>(new MemoryCacheStore());
  const energyService = new EnergyService(
    new CarbonClient(config.CARBON_API_BASE_URL),
    () => new Date(),
    forecastCache,
  );
  const windowsService = new WindowsService(energyService);
  const chargersRepository = new PrismaChargersRepository(prisma);
  const chargersService = new ChargersService(chargersRepository);
  const reservationsRepository = new PrismaReservationsRepository(prisma);
  const reservationsService = new ReservationsService(reservationsRepository, chargersRepository);
  const availabilityService = new AvailabilityService(
    energyService,
    chargersRepository,
    reservationsRepository,
  );
  const plansService = new PlansService(energyService, chargersRepository, reservationsRepository);
  const accountsService = new AccountsService(new PrismaAccountsRepository(prisma), config.SESSION_SECRET);
  const app = createApp(config, {
    accountsService,
    energyService,
    windowsService,
    availabilityService,
    plansService,
    chargersService,
    reservationsService,
    logRequest: (line) => {
      logger.info(line);
    },
  });

  const server = app.listen(config.PORT, () => {
    console.log(`Backend listening on port ${config.PORT}`);
  });

  // Render stops the service with SIGTERM (Ctrl+C locally sends SIGINT): finish open requests and
  // release the database.
  const shutdown = (exitCode: number) => {
    server.close(() => {
      void prisma.$disconnect().finally(() => process.exit(exitCode));
    });
  };
  process.on('SIGTERM', () => {
    shutdown(0);
  });
  process.on('SIGINT', () => {
    shutdown(0);
  });
  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', reason);
    shutdown(1);
  });
}

// Importing this module (from a test, for example) must not open a port.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}
