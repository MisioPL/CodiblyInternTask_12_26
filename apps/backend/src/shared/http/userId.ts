import type { Request } from 'express';
import { z } from 'zod';

// Anonymous identity: the frontend generates a UUID once and sends it with every request.
// It is not authentication, only a way to tell users' reservations apart.
const headersSchema = z.object({ 'x-user-id': z.uuid() });

export function getUserId(req: Request): string {
  return headersSchema.parse(req.headers)['x-user-id'];
}
