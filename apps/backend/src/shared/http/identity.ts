import type { Request, RequestHandler } from 'express';
import { z } from 'zod';
import { UnauthorizedError } from '../errors/UnauthorizedError.js';

declare module 'express-serve-static-core' {
  interface Request {
    // Set by `identify` when the request carries a valid session token.
    accountId?: string;
  }
}

// Who is asking is either an account (a signed session token in "Authorization: Bearer ...") or,
// without one, an anonymous browser: the frontend generates a UUID once and sends it in
// "X-User-Id". The anonymous id is not authentication, only a way to tell reservations apart.
const headersSchema = z.object({ 'x-user-id': z.uuid() });

export function getUserId(req: Request): string {
  return req.accountId ?? headersSchema.parse(req.headers)['x-user-id'];
}

// `verifyToken` returns the account id for a good token and null otherwise; how tokens are made is
// the business of the accounts module. A token that is sent but is not good (forged, damaged,
// expired) is refused outright, so the frontend learns that it has to sign in again instead of
// quietly acting as somebody anonymous.
export function identify(verifyToken: (token: string) => string | null): RequestHandler {
  return (req, _res, next) => {
    const header = req.headers.authorization;
    if (header === undefined) {
      next();
      return;
    }
    const token = /^Bearer (.+)$/.exec(header)?.[1];
    const accountId = token ? verifyToken(token) : null;
    if (!accountId) {
      next(new UnauthorizedError('INVALID_SESSION', 'The session is not valid, sign in again'));
      return;
    }
    req.accountId = accountId;
    next();
  };
}
