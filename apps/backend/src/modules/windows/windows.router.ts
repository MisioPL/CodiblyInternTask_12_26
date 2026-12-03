import { Router } from 'express';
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
