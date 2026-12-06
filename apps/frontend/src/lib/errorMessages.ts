import { ApiError } from '../api/client';
import { pl, type MessageKey } from '../i18n/pl';
import { DEFAULT_LANGUAGE, translatorFor, type Translate } from '../i18n/translate';

const isMessageKey = (key: string): key is MessageKey => key in pl;

// The text for an error in the language of `t`. A code is known when the dictionary has an
// `error.<CODE>` text for it, so adding the text is all it takes. The server's own message is
// never shown.
export function getErrorMessage(error: unknown, t: Translate = translatorFor(DEFAULT_LANGUAGE)): string {
  if (error instanceof ApiError) {
    const key = `error.${error.code}`;
    if (key !== 'error.fallback' && isMessageKey(key)) return t(key);
  }
  return t('error.fallback');
}
