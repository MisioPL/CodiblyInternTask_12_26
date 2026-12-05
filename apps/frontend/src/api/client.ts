import { API_URL } from '../config';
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
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, asUser = false } = options;
  const headers: Record<string, string> = {};
  if (asUser) headers['X-User-Id'] = getUserId();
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
    throw await toApiError(response);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function apiGet<T>(path: string, signal?: AbortSignal, asUser = false): Promise<T> {
  return request<T>(path, { signal, asUser });
}

export function apiPost<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, { method: 'POST', body, asUser: true });
}

export function apiDelete(path: string): Promise<void> {
  return request<void>(path, { method: 'DELETE', asUser: true });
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
