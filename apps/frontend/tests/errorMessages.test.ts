import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api/client';
import { getErrorMessage } from '../src/lib/errorMessages';

describe('getErrorMessage', () => {
  it.each([
    'NETWORK_ERROR',
    'UPSTREAM_ERROR',
    'RATE_LIMITED',
    'VALIDATION_ERROR',
    'NOT_FOUND',
    'INTERNAL_ERROR',
  ])(
    'has a dedicated message for %s',
    (code) => {
      const message = getErrorMessage(new ApiError(code, 'raw server text', 500));

      expect(message).not.toContain('raw server text');
      expect(message.length).toBeGreaterThan(0);
    },
  );

  it('gives different messages for different codes', () => {
    const network = getErrorMessage(new ApiError('NETWORK_ERROR', '', 0));
    const upstream = getErrorMessage(new ApiError('UPSTREAM_ERROR', '', 502));

    expect(network).not.toBe(upstream);
  });

  it('uses a generic message for unknown codes and non-API errors', () => {
    const unknownCode = getErrorMessage(new ApiError('SOMETHING_NEW', 'x', 500));
    const plainError = getErrorMessage(new Error('boom'));

    expect(unknownCode).toBe(plainError);
    expect(plainError).not.toContain('boom');
  });
});
