import cors from 'cors';
import express, { type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Config } from './config.js';
import { createChargersRouter } from './modules/chargers/chargers.router.js';
import type { ChargersService } from './modules/chargers/chargers.service.js';
import { createEnergyRouter } from './modules/energy/energy.router.js';
import type { EnergyService } from './modules/energy/energy.service.js';
import { createWindowsRouter } from './modules/windows/windows.router.js';
import type { WindowsService } from './modules/windows/windows.service.js';
import { errorHandler, notFoundHandler, type ApiErrorBody } from './shared/errors/errorHandler.js';

export interface AppDependencies {
  chargersService: ChargersService;
  energyService: EnergyService;
  windowsService: WindowsService;
}

export type AppConfig = Pick<Config, 'CORS_ORIGIN' | 'TRUST_PROXY' | 'RATE_LIMIT_PER_MINUTE'>;

const RATE_LIMIT_WINDOW_MS = 60_000;

export function createApp(config: AppConfig, deps: AppDependencies): Express {
  const app = express();

  app.set('trust proxy', config.TRUST_PROXY);
  app.use(cors({ origin: config.CORS_ORIGIN }));
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(
    '/api',
    rateLimit({
      windowMs: RATE_LIMIT_WINDOW_MS,
      limit: config.RATE_LIMIT_PER_MINUTE,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (_req, res) => {
        const body: ApiErrorBody = {
          code: 'RATE_LIMITED',
          message: 'Too many requests, please try again later',
        };
        res.status(429).json(body);
      },
    }),
  );
  app.use('/api/chargers', createChargersRouter(deps.chargersService));
  app.use('/api/energy', createEnergyRouter(deps.energyService));
  app.use('/api/charging-window', createWindowsRouter(deps.windowsService));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
