import cors from 'cors';
import express, { type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { Config } from './config.js';
import { createAccountsRouter } from './modules/accounts/accounts.router.js';
import type { AccountsService } from './modules/accounts/accounts.service.js';
import { createChargersRouter } from './modules/chargers/chargers.router.js';
import type { ChargersService } from './modules/chargers/chargers.service.js';
import { createEnergyRouter } from './modules/energy/energy.router.js';
import type { EnergyService } from './modules/energy/energy.service.js';
import { createReservationPlansRouter } from './modules/reservations/reservations.plans.router.js';
import { createReservationsRouter } from './modules/reservations/reservations.router.js';
import type { ReservationsService } from './modules/reservations/reservations.service.js';
import { createPlansRouter } from './modules/plans/plans.router.js';
import type { PlansService } from './modules/plans/plans.service.js';
import type { AvailabilityService } from './modules/windows/windows.availability.service.js';
import { createAvailabilityRouter, createWindowsRouter } from './modules/windows/windows.router.js';
import type { WindowsService } from './modules/windows/windows.service.js';
import { requestLogger } from './shared/http/requestLogger.js';
import { identify } from './shared/http/identity.js';
import { readSessionToken } from './modules/accounts/session.js';
import { mapDatabaseError } from './db/errorMapper.js';
import { createErrorHandler, notFoundHandler, type ApiErrorBody } from './shared/errors/errorHandler.js';

export interface AppDependencies {
  chargersService: ChargersService;
  reservationsService: ReservationsService;
  energyService: EnergyService;
  windowsService: WindowsService;
  availabilityService: AvailabilityService;
  plansService: PlansService;
  accountsService: AccountsService;
  // The clock the sessions are checked against.
  now?: () => Date;
  // Where the one-line-per-request log goes; without it requests are not logged.
  logRequest?: (line: string) => void;
}

export type AppConfig = Pick<
  Config,
  | 'CORS_ORIGIN'
  | 'TRUST_PROXY'
  | 'RATE_LIMIT_PER_MINUTE'
  | 'RESERVATION_RATE_LIMIT_PER_MINUTE'
  | 'AUTH_RATE_LIMIT_PER_MINUTE'
  | 'ANONYMOUS_RATE_LIMIT_PER_MINUTE'
  | 'SESSION_SECRET'
>;

const RATE_LIMIT_WINDOW_MS = 60_000;

export function createApp(config: AppConfig, deps: AppDependencies): Express {
  const app = express();

  app.set('trust proxy', config.TRUST_PROXY);
  if (deps.logRequest) app.use(requestLogger(deps.logRequest));
  // The API sends JSON only, so nothing it sends may be loaded or framed as a page. Its answers are
  // read by the frontend from another address, hence the resource policy.
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  app.use(cors({ origin: config.CORS_ORIGIN }));
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', limiter(config.RATE_LIMIT_PER_MINUTE));
  const now = deps.now ?? (() => new Date());
  app.use(
    '/api',
    identify((token) => readSessionToken(token, config.SESSION_SECRET, now())),
  );
  app.use(
    '/api/accounts',
    createAccountsRouter(deps.accountsService, {
      limitAttempts: limiter(config.AUTH_RATE_LIMIT_PER_MINUTE),
      limitAnonymous: limiter(config.ANONYMOUS_RATE_LIMIT_PER_MINUTE),
    }),
  );
  // One limit for creating anything, so that plans cannot be used to get around it.
  const limitCreation = limiter(config.RESERVATION_RATE_LIMIT_PER_MINUTE);
  app.use('/api/reservations', createReservationsRouter(deps.reservationsService, limitCreation));
  app.use('/api/reservation-plans', createReservationPlansRouter(deps.reservationsService, limitCreation));
  app.use('/api/chargers', createChargersRouter(deps.chargersService));
  app.use('/api/energy', createEnergyRouter(deps.energyService));
  app.use('/api/charging-plan', createPlansRouter(deps.plansService));
  app.use('/api/charging-window/available', createAvailabilityRouter(deps.availabilityService));
  app.use('/api/charging-window', createWindowsRouter(deps.windowsService));

  app.use(notFoundHandler);
  app.use(createErrorHandler([mapDatabaseError]));

  return app;
}

function limiter(limit: number) {
  return rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      const body: ApiErrorBody = {
        code: 'RATE_LIMITED',
        message: 'Too many requests, please try again later',
      };
      res.status(429).json(body);
    },
  });
}
