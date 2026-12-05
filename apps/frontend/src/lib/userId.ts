const STORAGE_KEY = 'ev-charging-user-id';

let cached: string | null = null;

// Anonymous identity: a UUID created once and kept in localStorage. It is not a login, it only
// tells this browser's reservations apart from other people's.
export function getUserId(): string {
  if (cached) return cached;

  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      cached = stored;
      return stored;
    }
  } catch {
    // Storage can be unavailable (private mode); the id then lives only for this page load.
  }

  cached = crypto.randomUUID();
  try {
    localStorage.setItem(STORAGE_KEY, cached);
  } catch {
    // See above.
  }
  return cached;
}
