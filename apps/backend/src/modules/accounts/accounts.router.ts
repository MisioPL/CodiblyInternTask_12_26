import { Router, type RequestHandler } from 'express';
import { getUserId } from '../../shared/http/identity.js';
import { credentialsSchema } from './accounts.schema.js';
import type { AccountsService } from './accounts.service.js';

// `limitAttempts` is a strict rate limit for the calls where a password can be guessed.
export function createAccountsRouter(service: AccountsService, limitAttempts: RequestHandler): Router {
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  router.post('/anonymous', limitAttempts, (_req, res) => {
    res.status(201).json(service.startAnonymous());
  });

  router.post('/', limitAttempts, async (req, res) => {
    const userId = getUserId(req);
    res.status(201).json(await service.register(userId, credentialsSchema.parse(req.body)));
  });

  router.post('/login', limitAttempts, async (req, res) => {
    res.json(await service.login(credentialsSchema.parse(req.body)));
  });

  router.get('/me', async (req, res) => {
    res.json({ account: await service.whoIs(getUserId(req)) });
  });

  return router;
}
