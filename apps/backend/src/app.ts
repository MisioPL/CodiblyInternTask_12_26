import cors from 'cors';
import express, { type Express } from 'express';
import type { Config } from './config.js';
import { createEnergyRouter } from './modules/energy/energy.router.js';
import type { EnergyService } from './modules/energy/energy.service.js';
import { createWindowsRouter } from './modules/windows/windows.router.js';
import type { WindowsService } from './modules/windows/windows.service.js';
import { errorHandler, notFoundHandler } from './shared/errors/errorHandler.js';

export interface AppDependencies {
  energyService: EnergyService;
  windowsService: WindowsService;
}

export function createApp(config: Pick<Config, 'CORS_ORIGIN'>, deps: AppDependencies): Express {
  const app = express();

  app.use(cors({ origin: config.CORS_ORIGIN }));
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api/energy', createEnergyRouter(deps.energyService));
  app.use('/api/charging-window', createWindowsRouter(deps.windowsService));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
