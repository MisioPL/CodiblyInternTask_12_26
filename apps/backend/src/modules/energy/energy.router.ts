import { Router, type Request, type Response } from 'express';
import type { EnergyService, Forecast } from './energy.service.js';

export function createEnergyRouter(service: EnergyService): Router {
  const router = Router();

  // The body only depends on the data version, so it doubles as the ETag and a matching
  // If-None-Match gets a 304 without building the response.
  const respond = (
    req: Request,
    res: Response,
    forecast: Forecast,
    variant: string,
    build: (forecast: Forecast) => unknown,
  ): void => {
    res.set('Cache-Control', `public, max-age=${service.maxAgeSeconds(forecast)}`);
    res.set('ETag', `"${forecast.dataVersion}-${variant}"`);
    if (req.fresh) {
      res.status(304).end();
      return;
    }
    res.json(build(forecast));
  };

  router.get('/mix', async (req, res) => {
    respond(req, res, await service.getForecast(), 'mix', (forecast) => service.mixFrom(forecast));
  });

  router.get('/intervals', async (req, res) => {
    respond(req, res, await service.getForecast(), 'intervals', (forecast) =>
      service.intervalsFrom(forecast),
    );
  });

  return router;
}
