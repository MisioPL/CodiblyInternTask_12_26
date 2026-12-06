import { ApiError } from '../api/client';
import type { MessageKey } from '../i18n/pl';
import { DEFAULT_LANGUAGE, translatorFor, type Translate } from '../i18n/translate';

const KNOWN_CODES = new Set([
  'NETWORK_ERROR',
  'UPSTREAM_ERROR',
  'NOT_ENOUGH_DATA',
  'SLOT_TAKEN',
  'IN_PAST',
  'TOO_FAR',
  'INVALID_PLAN',
  'LOGIN_TAKEN',
  'BROWSER_ALREADY_LINKED',
  'INVALID_CREDENTIALS',
  'LOGIN_LOCKED',
  'INVALID_RESPONSE',
  'INVALID_SESSION',
  'RATE_LIMITED',
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'INTERNAL_ERROR',
]);

// The text for an error in the language of `t`. The server's own message is never shown.
export function getErrorMessage(error: unknown, t: Translate = translatorFor(DEFAULT_LANGUAGE)): string {
  if (error instanceof ApiError && KNOWN_CODES.has(error.code)) {
    return t(`error.${error.code}` as MessageKey);
  }
  return t('error.fallback');
}
