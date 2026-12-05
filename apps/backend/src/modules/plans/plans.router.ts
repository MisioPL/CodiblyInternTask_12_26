import { Router } from 'express';
import { chargingPlanQuerySchema } from './plans.schema.js';
import type { PlansService } from './plans.service.js';

export function createPlansRouter(service: PlansService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    // Depends on reservations, which change at any moment.
    res.set('Cache-Control', 'no-store');
    res.json(await service.findPlans(chargingPlanQuerySchema.parse(req.query)));
  });

  return router;
}
