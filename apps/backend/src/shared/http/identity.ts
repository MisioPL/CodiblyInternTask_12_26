import type { Request, RequestHandler } from 'express';
import { UnauthorizedError } from '../errors/UnauthorizedError.js';

declare module 'express-serve-static-core' {
  interface Request {
    // Set by `identify` when the request carries a valid token.
    ownerId?: string;
  }
}

// Who is asking is always a signed token in "Authorization: Bearer ...": either an account's
// session or the token the server gave to an anonymous browser. The id inside cannot be chosen by
// the client, so one browser cannot act as another or take over its reservations.
export function getUserId(req: Request): string {
  if (!req.ownerId) {
    throw new UnauthorizedError('MISSING_SESSION', 'Start a session first (POST /api/accounts/anonymous)');
  }
  return req.ownerId;
}

// `verifyToken` returns the owner id for a good token and null otherwise; how tokens are made is
// the business of the accounts module. A token that is sent but is not good (forged, damaged,
// expired) is refused outright, so the frontend learns that it has to get a new one.
export function identify(verifyToken: (token: string) => string | null): RequestHandler {
  return (req, _res, next) => {
    const header = req.headers.authorization;
    if (header === undefined) {
      next();
      return;
    }
    const token = /^Bearer (.+)$/.exec(header)?.[1];
    const ownerId = token ? verifyToken(token) : null;
    if (!ownerId) {
      next(new UnauthorizedError('INVALID_SESSION', 'The session is not valid, start a new one'));
      return;
    }
    req.ownerId = ownerId;
    next();
  };
}
