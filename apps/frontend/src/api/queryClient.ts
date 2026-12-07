import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './client';

// A failed read is tried again only when trying again can help: the network dropped, or the server
// failed for a moment. A refusal (4xx), an answer of the wrong shape and a timeout (already two
// minutes) would only repeat themselves, so the person sees the error at once and can retry by hand.
const MAX_RETRIES = 2;

export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_RETRIES) return false;
  if (!(error instanceof ApiError)) return true;
  if (error.code === 'TIMEOUT' || error.code === 'INVALID_RESPONSE') return false;
  return error.status === 0 || error.status >= 500;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: shouldRetry } } });
}
