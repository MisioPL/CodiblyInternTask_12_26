import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api/client';
import { shouldRetry } from '../src/api/queryClient';

const error = (code: string, status: number) => new ApiError(code, 'x', status);

describe('shouldRetry', () => {
  it('tries again after a dropped connection and after a server failure', () => {
    expect(shouldRetry(0, error('NETWORK_ERROR', 0))).toBe(true);
    expect(shouldRetry(1, error('UPSTREAM_ERROR', 502))).toBe(true);
    expect(shouldRetry(0, new TypeError('failed'))).toBe(true);
  });

  it('gives up after two retries', () => {
    expect(shouldRetry(2, error('NETWORK_ERROR', 0))).toBe(false);
  });

  it('does not repeat what would only fail again', () => {
    expect(shouldRetry(0, error('VALIDATION_ERROR', 400))).toBe(false);
    expect(shouldRetry(0, error('NOT_FOUND', 404))).toBe(false);
    expect(shouldRetry(0, error('NOT_ENOUGH_DATA', 422))).toBe(false);
    expect(shouldRetry(0, error('TIMEOUT', 0))).toBe(false);
    expect(shouldRetry(0, error('INVALID_RESPONSE', 200))).toBe(false);
  });
});
