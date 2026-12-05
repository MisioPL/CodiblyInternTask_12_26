import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'ev-charging-session';

export interface Session {
  login: string;
  token: string;
}

const listeners = new Set<() => void>();
let cached: Session | null | undefined;

function read(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    return typeof parsed.login === 'string' && typeof parsed.token === 'string'
      ? { login: parsed.login, token: parsed.token }
      : null;
  } catch {
    return null;
  }
}

// The account this browser is signed in to, or null when it acts anonymously.
export function getSession(): Session | null {
  if (cached === undefined) cached = read();
  return cached;
}

export function setSession(session: Session | null): void {
  cached = session;
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private mode); the session then lives until the page is closed.
  }
  listeners.forEach((listener) => listener());
}

// For tests: forget what was read from the storage.
export function resetSessionCache(): void {
  cached = undefined;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSession(): Session | null {
  return useSyncExternalStore(subscribe, getSession, getSession);
}
