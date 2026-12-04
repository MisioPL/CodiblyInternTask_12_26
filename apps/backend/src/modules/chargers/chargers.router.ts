import { Router } from 'express';
import type { ChargersService } from './chargers.service.js';

export function createChargersRouter(service: ChargersService): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    res.json({ chargers: await service.list() });
  });

  return router;
}
