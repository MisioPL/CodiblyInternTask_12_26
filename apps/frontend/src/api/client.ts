import type { z } from 'zod';
import { API_URL } from '../config';
import { getSession, setSession } from '../lib/session';
import { MINUTE_MS } from '../lib/time';
import { getAnonymousToken, setAnonymousToken } from '../lib/anonymousSession';
import { anonymousSchema, apiErrorSchema } from './schemas';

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

// How long to wait for the server to start answering. Longer than the minute a sleeping free
// host needs to wake up, so a slow first call still works; shorter than waiting for ever.
export const REQUEST_TIMEOUT_MS = 2 * MINUTE_MS;

// The caller's signal (if any) plus a deadline. `timedOut()` tells which of them ended the call.
function withDeadline(callerSignal: AbortSignal | undefined) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  const abort = () => {
    controller.abort();
  };
  if (callerSignal?.aborted) abort();
  callerSignal?.addEventListener('abort', abort);
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    stop: () => {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', abort);
    },
  };
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  // Adds the identity (the account's session or the anonymous token). Only for user-specific
  // calls, since the Authorization header makes the browser send a preflight request first.
  asUser?: boolean;
  // With `asUser`: act as the anonymous browser even if an account is signed in (creating one).
  anonymous?: boolean;
}

let pendingAnonymous: Promise<string> | null = null;

// The token of this browser; the first call in a browser without one asks the server for it.
// Calls that start together wait for the same answer instead of asking twice.
function anonymousToken(): Promise<string> {
  const stored = getAnonymousToken();
  if (stored) return Promise.resolve(stored);
  pendingAnonymous ??= request('/api/accounts/anonymous', { method: 'POST' }, anonymousSchema)
    .then(({ token }) => {
      setAnonymousToken(token);
      return token;
    })
    .finally(() => {
      pendingAnonymous = null;
    });
  return pendingAnonymous;
}

// The schema is what the response must look like; without one the call has no response body.
async function request<S extends z.ZodType>(
  path: string,
  options: RequestOptions = {},
  schema?: S,
  retried = false,
): Promise<z.infer<S>> {
  const { method = 'GET', body, signal, asUser = false, anonymous = false } = options;
  const headers: Record<string, string> = {};
  const session = anonymous ? null : getSession();
  if (asUser) {
    headers['Authorization'] = `Bearer ${session ? session.token : await anonymousToken()}`;
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const deadline = withDeadline(signal);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: deadline.signal,
    });
  } catch (error) {
    if (deadline.timedOut()) throw new ApiError('TIMEOUT', 'The server took too long to answer', 0);
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('NETWORK_ERROR', 'Cannot reach the server', 0);
  } finally {
    deadline.stop();
  }

  if (!response.ok) {
    const error = await toApiError(response);
    if (error.code === 'INVALID_SESSION' && asUser) {
      // The server no longer accepts the session (it has expired): the browser signs out.
      if (session) setSession(null);
      else if (!retried) {
        // An anonymous token that is out of date: take a new one and try once more.
        setAnonymousToken(null);
        return request(path, options, schema, true);
      }
    }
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
    const body = apiErrorSchema.safeParse(await response.json());
    if (body.success) {
      return new ApiError(body.data.code, body.data.message, response.status, body.data.details);
    }
  } catch {
    // Body was not JSON; fall through to the generic error.
  }
  return new ApiError('INTERNAL_ERROR', response.statusText, response.status);
}
