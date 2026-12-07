import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api/client';
import { translatorFor } from '../src/i18n/translate';
import { getErrorMessage } from '../src/lib/errorMessages';

describe('getErrorMessage', () => {
  it.each([
    'NETWORK_ERROR',
    'TIMEOUT',
    'UPSTREAM_ERROR',
    'RATE_LIMITED',
    'VALIDATION_ERROR',
    'NOT_FOUND',
    'INVALID_PLAN',
    'INTERNAL_ERROR',
  ])('has a dedicated message for %s', (code) => {
    const message = getErrorMessage(new ApiError(code, 'raw server text', 500));

    expect(message).not.toContain('raw server text');
    expect(message.length).toBeGreaterThan(0);
  });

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

describe('getErrorMessage in a chosen language', () => {
  const CODES = [
    'NETWORK_ERROR',
    'UPSTREAM_ERROR',
    'NOT_ENOUGH_DATA',
    'SLOT_TAKEN',
    'IN_PAST',
    'ALREADY_STARTED',
    'TOO_MANY_RESERVATIONS',
    'TOO_FAR',
    'RATE_LIMITED',
    'VALIDATION_ERROR',
    'NOT_FOUND',
    'MISSING_SESSION',
    'INVALID_SESSION',
    'UNKNOWN_CHARGER',
    'INVALID_PLAN',
    'INTERNAL_ERROR',
  ];

  it.each(CODES)('has a Polish and an English message for %s, and they differ', (code) => {
    const error = new ApiError(code, 'raw', 400);
    const polish = getErrorMessage(error, translatorFor('pl'));
    const english = getErrorMessage(error, translatorFor('en'));

    expect(polish).not.toBe(translatorFor('pl')('error.fallback'));
    expect(english).not.toBe(translatorFor('en')('error.fallback'));
    expect(polish).not.toBe(english);
  });

  it('gives every code its own message', () => {
    const messages = CODES.map((code) => getErrorMessage(new ApiError(code, '', 400), translatorFor('en')));

    expect(new Set(messages).size).toBe(CODES.length);
  });

  it('falls back in the chosen language', () => {
    expect(getErrorMessage(new Error('boom'), translatorFor('en'))).toBe(
      'Something went wrong. Please try again.',
    );
    expect(getErrorMessage(new ApiError('NEW_CODE', '', 500), translatorFor('pl'))).toBe(
      'Coś poszło nie tak. Spróbuj ponownie.',
    );
  });

  it('does not accept inherited object keys as codes', () => {
    expect(getErrorMessage(new ApiError('constructor', '', 500), translatorFor('en'))).toBe(
      translatorFor('en')('error.fallback'),
    );
  });
});

describe('getErrorMessage and the dictionary', () => {
  it('knows a code as soon as the dictionary has a text for it', () => {
    expect(getErrorMessage(new ApiError('LOGIN_LOCKED', 'x', 429))).toContain('godzin');
  });

  it('does not treat the word "fallback" as an error code of the server', () => {
    const generic = getErrorMessage(new Error('boom'));

    expect(getErrorMessage(new ApiError('fallback', 'x', 500))).toBe(generic);
  });
});
