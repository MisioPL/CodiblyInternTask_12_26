import { Router, type RequestHandler } from 'express';
import { getUserId } from '../../shared/http/identity.js';
import { createReservationPlanBodySchema } from './reservations.schema.js';
import type { ReservationsService } from './reservations.service.js';

// Reserving a whole plan at once. Cancelling one goes through DELETE /api/reservations/:id,
// which removes every part of the plan the reservation belongs to.
export function createReservationPlansRouter(
  service: ReservationsService,
  limitCreation: RequestHandler,
): Router {
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  router.post('/', limitCreation, async (req, res) => {
    const userId = getUserId(req);
    const body = createReservationPlanBodySchema.parse(req.body);
    res.status(201).json(await service.createPlan(userId, body));
  });

  return router;
}
