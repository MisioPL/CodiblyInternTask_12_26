import { Router } from 'express';
import type { AvailabilityService } from './windows.availability.service.js';
import { chargingWindowQuerySchema } from './windows.schema.js';
import type { WindowsService } from './windows.service.js';

export function createWindowsRouter(service: WindowsService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const { hours, sources } = chargingWindowQuerySchema.parse(req.query);
    res.json(await service.findBestWindow(hours, sources));
  });

  return router;
}

export function createAvailabilityRouter(service: AvailabilityService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const { hours, sources } = chargingWindowQuerySchema.parse(req.query);
    // Depends on reservations, which change at any moment.
    res.set('Cache-Control', 'no-store');
    res.json(await service.findAvailableWindow(hours, sources));
  });

  return router;
}
