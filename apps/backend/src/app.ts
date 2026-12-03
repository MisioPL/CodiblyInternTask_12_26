import cors from 'cors';
import express, { type Express } from 'express';
import type { Config } from './config.js';

export function createApp(config: Pick<Config, 'CORS_ORIGIN'>): Express {
  const app = express();

  app.use(cors({ origin: config.CORS_ORIGIN }));
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  return app;
}
