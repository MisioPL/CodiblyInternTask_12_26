import { createHmac, timingSafeEqual } from 'node:crypto';
import { DAY_MS } from '../../shared/time.js';

export const SESSION_DAYS = 30;
// A browser without an account keeps its identity much longer: it is what its reservations hang on.
export const ANONYMOUS_DAYS = 365;

const sign = (secret: string, payload: string) =>
  createHmac('sha256', secret).update(payload).digest('base64url');

// A session is a signed statement "this is the owner userId until expiresAt". Nothing is stored
// on the server; logging out means the browser forgets the token. The same kind of token stands for
// an anonymous browser (made by the server, see `startAnonymous`) and for an account.
export function createSessionToken(
  userId: string,
  secret: string,
  now: Date,
  days: number = SESSION_DAYS,
): string {
  const payload = Buffer.from(JSON.stringify({ u: userId, e: now.getTime() + days * DAY_MS })).toString(
    'base64url',
  );
  return `${payload}.${sign(secret, payload)}`;
}

// The owner the token stands for, or null when it is forged, damaged or out of date.
export function readSessionToken(token: string, secret: string, now: Date): string | null {
  const [payload, signature, ...rest] = token.split('.');
  if (!payload || !signature || rest.length > 0) return null;

  const expected = Buffer.from(sign(secret, payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  try {
    const body = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { u?: unknown; e?: unknown };
    if (typeof body.u !== 'string' || typeof body.e !== 'number') return null;
    return body.e > now.getTime() ? body.u : null;
  } catch {
    return null;
  }
}
