import { Router, type RequestHandler } from 'express';
import { getUserId } from '../../shared/http/identity.js';
import {
  calendarQuerySchema,
  createReservationBodySchema,
  listQuerySchema,
  reservationIdParamsSchema,
} from './reservations.schema.js';
import type { ReservationsService } from './reservations.service.js';

// `limitCreation` is a stricter rate limit applied only to creating reservations.
export function createReservationsRouter(
  service: ReservationsService,
  limitCreation: RequestHandler,
): Router {
  const router = Router();

  // Responses depend on who asks, so shared caches must not keep them.
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  router.post('/', limitCreation, async (req, res) => {
    const userId = getUserId(req);
    const body = createReservationBodySchema.parse(req.body);
    res.status(201).json(await service.create(userId, body));
  });

  router.get('/', async (req, res) => {
    const userId = getUserId(req);
    res.json(await service.listMine(userId, listQuerySchema.parse(req.query)));
  });

  router.get('/calendar', async (req, res) => {
    const userId = getUserId(req);
    const { from, to } = calendarQuerySchema.parse(req.query);
    res.json({ reservations: await service.calendar(userId, from, to) });
  });

  router.delete('/:id', async (req, res) => {
    const userId = getUserId(req);
    const { id } = reservationIdParamsSchema.parse(req.params);
    await service.cancel(userId, id);
    res.status(204).end();
  });

  return router;
}
