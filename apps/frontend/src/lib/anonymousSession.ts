const STORAGE_KEY = 'ev-charging-anonymous-token';
// Before the server made the identity, the browser invented a UUID and kept it here.
const LEGACY_KEY = 'ev-charging-user-id';

let cached: string | null | undefined;

// The identity of this browser while no account is signed in: a signed token the server gave it
// (POST /api/accounts/anonymous). The browser cannot make or change one, only keep it.
export function getAnonymousToken(): string | null {
  if (cached === undefined) {
    try {
      cached = localStorage.getItem(STORAGE_KEY);
    } catch {
      cached = null;
    }
  }
  return cached;
}

export function setAnonymousToken(token: string | null): void {
  cached = token;
  try {
    localStorage.removeItem(LEGACY_KEY);
    if (token) localStorage.setItem(STORAGE_KEY, token);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private mode); the identity then lives until the page is closed.
  }
}

// For tests: forget what was read from the storage.
export function resetAnonymousCache(): void {
  cached = undefined;
}
