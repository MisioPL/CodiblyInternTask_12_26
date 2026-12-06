import type { z } from 'zod';
import { API_URL } from '../config';
import { getSession, setSession } from '../lib/session';
import { getUserId } from '../lib/userId';
import type { ApiErrorBody } from './types';

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  // Adds the anonymous user id. Only for user-specific calls, since a custom header makes the
  // browser send a preflight request first.
  asUser?: boolean;
  // With `asUser`: act as the anonymous browser even if an account is signed in (creating one).
  anonymous?: boolean;
}

// The schema is what the response must look like; without one the call has no response body.
async function request<S extends z.ZodType>(
  path: string,
  options: RequestOptions = {},
  schema?: S,
): Promise<z.infer<S>> {
  const { method = 'GET', body, signal, asUser = false, anonymous = false } = options;
  const headers: Record<string, string> = {};
  const session = anonymous ? null : getSession();
  if (asUser) {
    if (session) headers['Authorization'] = `Bearer ${session.token}`;
    else headers['X-User-Id'] = getUserId();
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('NETWORK_ERROR', 'Cannot reach the server', 0);
  }

  if (!response.ok) {
    const error = await toApiError(response);
    // The server no longer accepts the session (it has expired): the browser signs out.
    if (error.code === 'INVALID_SESSION' && session) setSession(null);
    throw error;
  }
  if (!schema) return undefined as z.infer<S>;
  return parseResponse(response, schema);
}

// A response that does not look as expected is an error of its own, not data the screen draws.
async function parseResponse<S extends z.ZodType>(response: Response, schema: S): Promise<z.infer<S>> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError('INVALID_RESPONSE', 'The response is not JSON', response.status);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(
      'INVALID_RESPONSE',
      'The response has an unexpected shape',
      response.status,
      parsed.error.issues,
    );
  }
  return parsed.data;
}

export function apiGet<S extends z.ZodType>(
  path: string,
  schema: S,
  signal?: AbortSignal,
  asUser = false,
): Promise<z.infer<S>> {
  return request(path, { signal, asUser }, schema);
}

export function apiPost<S extends z.ZodType>(path: string, body: unknown, schema: S): Promise<z.infer<S>> {
  return request(path, { method: 'POST', body, asUser: true }, schema);
}

// Without any identity: signing in happens before there is one.
export function apiPostPublic<S extends z.ZodType>(
  path: string,
  body: unknown,
  schema: S,
): Promise<z.infer<S>> {
  return request(path, { method: 'POST', body }, schema);
}

// Creating an account: the anonymous identity of this browser is what the account takes over.
export function apiPostAnonymous<S extends z.ZodType>(
  path: string,
  body: unknown,
  schema: S,
): Promise<z.infer<S>> {
  return request(path, { method: 'POST', body, asUser: true, anonymous: true }, schema);
}

export async function apiDelete(path: string): Promise<void> {
  await request(path, { method: 'DELETE', asUser: true });
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as Partial<ApiErrorBody>;
    if (typeof body.code === 'string' && typeof body.message === 'string') {
      return new ApiError(body.code, body.message, response.status, body.details);
    }
  } catch {
    // Body was not JSON; fall through to the generic error.
  }
  return new ApiError('INTERNAL_ERROR', response.statusText, response.status);
}
