import { ApiError } from '../api/client';

const MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.',
  UPSTREAM_ERROR: 'Dostawca danych o energii jest chwilowo niedostępny. Spróbuj za chwilę.',
  VALIDATION_ERROR: 'Wysłane dane są niepoprawne.',
  NOT_FOUND: 'Nie znaleziono żądanego zasobu.',
  INTERNAL_ERROR: 'Wystąpił nieoczekiwany błąd serwera.',
};

const FALLBACK = 'Coś poszło nie tak. Spróbuj ponownie.';

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return MESSAGES[error.code] ?? FALLBACK;
  }
  return FALLBACK;
}
