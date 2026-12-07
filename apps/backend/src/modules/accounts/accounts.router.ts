import { Router, type RequestHandler } from 'express';
import { getUserId } from '../../shared/http/identity.js';
import { credentialsSchema } from './accounts.schema.js';
import type { AccountsService } from './accounts.service.js';

interface AccountsLimits {
  // Strict: for the calls where a password can be guessed.
  limitAttempts: RequestHandler;
  // Looser and counted apart: handing out anonymous tokens guesses nothing, and many browsers
  // can arrive from one address.
  limitAnonymous: RequestHandler;
}

export function createAccountsRouter(
  service: AccountsService,
  { limitAttempts, limitAnonymous }: AccountsLimits,
): Router {
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  router.post('/anonymous', limitAnonymous, (_req, res) => {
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
