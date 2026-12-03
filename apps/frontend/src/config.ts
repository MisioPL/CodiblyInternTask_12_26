const apiUrl: string | undefined =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:3001' : undefined);

if (!apiUrl) {
  throw new Error('VITE_API_URL is not set');
}

export const API_URL = apiUrl.replace(/\/$/, '');
