import type { Request, RequestHandler } from 'express';
import { z } from 'zod';
import { readSessionToken } from '../../modules/accounts/session.js';
import { UnauthorizedError } from '../errors/UnauthorizedError.js';

// Who is asking is either an account (a signed session token in "Authorization: Bearer ...") or,
// without one, an anonymous browser: the frontend generates a UUID once and sends it in
// "X-User-Id". The anonymous id is not authentication, only a way to tell reservations apart.
const headersSchema = z.object({ 'x-user-id': z.uuid() });

const signedIn = new WeakMap<Request, string>();

export function getUserId(req: Request): string {
  return signedIn.get(req) ?? headersSchema.parse(req.headers)['x-user-id'];
}

// A token that is sent but is not good (forged, damaged, expired) is refused outright, so the
// frontend learns that it has to sign in again instead of quietly acting as somebody anonymous.
export function readSession(secret: string, now: () => Date): RequestHandler {
  return (req, _res, next) => {
    const header = req.headers.authorization;
    if (header === undefined) {
      next();
      return;
    }
    const token = /^Bearer (.+)$/.exec(header)?.[1];
    const userId = token ? readSessionToken(token, secret, now()) : null;
    if (!userId) {
      next(new UnauthorizedError('INVALID_SESSION', 'The session is not valid, sign in again'));
      return;
    }
    signedIn.set(req, userId);
    next();
  };
}
