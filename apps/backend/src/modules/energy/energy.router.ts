import { Router } from 'express';
import type { EnergyService } from './energy.service.js';

export function createEnergyRouter(service: EnergyService): Router {
  const router = Router();

  router.get('/mix', async (_req, res) => {
    res.json(await service.getMix());
  });

  router.get('/intervals', async (_req, res) => {
    res.json(await service.getIntervals());
  });

  return router;
}
