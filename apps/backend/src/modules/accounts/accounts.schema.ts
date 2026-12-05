import { z } from 'zod';

// Letters, digits and . _ - only: a login is not a place for a name or an e-mail address.
const login = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,32}$/, 'Login: 3-32 characters, a-z, 0-9, . _ -');

// Digits alone are fine; what counts is that it is not made of personal data.
const password = z.string().min(8, 'Password: at least 8 characters').max(128);

export const credentialsSchema = z.object({ login, password });

export type Credentials = z.infer<typeof credentialsSchema>;
