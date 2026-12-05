import { ApiError } from '../api/client';

const MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.',
  UPSTREAM_ERROR: 'Dostawca danych o energii jest chwilowo niedostępny. Spróbuj za chwilę.',
  NOT_ENOUGH_DATA:
    'Brak wystarczających danych prognozy dla takiego okna. Spróbuj krótszego ładowania lub wróć później.',
  SLOT_TAKEN: 'Ta ładowarka jest już zajęta w wybranym terminie.',
  IN_PAST: 'Rezerwacja musi zaczynać się w przyszłości.',
  TOO_FAR: 'Rezerwacja może zaczynać się najwyżej 31 dni od teraz.',
  RATE_LIMITED: 'Zbyt wiele zapytań. Odczekaj chwilę i spróbuj ponownie.',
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
