import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiGet, apiPost, apiPostAnonymous, apiPostPublic } from '../src/api/client';
import { getSession, resetSessionCache, setSession } from '../src/lib/session';
import { getAnonymousToken, resetAnonymousCache, setAnonymousToken } from '../src/lib/anonymousSession';
import { jsonResponse, ANY } from './fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  resetSessionCache();
});

const headersOf = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls[0]![1].headers as Record<string, string>;
const stub = (response: Response = jsonResponse({})) => {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('session storage', () => {
  it('starts without a session', () => {
    expect(getSession()).toBeNull();
  });

  it('keeps a session in the storage and forgets it', () => {
    setSession({ login: 'janek', token: 'abc' });
    resetSessionCache();

    expect(getSession()).toEqual({ login: 'janek', token: 'abc' });

    setSession(null);
    resetSessionCache();
    expect(getSession()).toBeNull();
  });

  it('ignores a damaged stored session', () => {
    localStorage.setItem('ev-charging-session', '{not json');
    resetSessionCache();
    expect(getSession()).toBeNull();

    localStorage.setItem('ev-charging-session', JSON.stringify({ login: 1 }));
    resetSessionCache();
    expect(getSession()).toBeNull();
  });
});

describe('API client with a session', () => {
  it('sends the token instead of the browser id', async () => {
    setSession({ login: 'janek', token: 'tok' });
    const fetchMock = stub();

    await apiGet('/api/reservations', ANY, undefined, true);

    expect(headersOf(fetchMock)).toEqual({ Authorization: 'Bearer tok' });
  });

  it('sends the anonymous token of the browser when there is no session', async () => {
    const fetchMock = stub();

    await apiGet('/api/reservations', ANY, undefined, true);

    expect(headersOf(fetchMock)).toEqual({ Authorization: 'Bearer test-anonymous-token' });
  });

  it('sends nothing on plain requests, even when signed in', async () => {
    setSession({ login: 'janek', token: 'tok' });
    const fetchMock = stub();

    await apiGet('/api/energy/mix', ANY);

    expect(headersOf(fetchMock)).toEqual({});
  });

  it('creates an account as the anonymous browser, never with the token', async () => {
    setSession({ login: 'janek', token: 'tok' });
    const fetchMock = stub();

    await apiPostAnonymous('/api/accounts', { login: 'x' }, ANY);

    expect(headersOf(fetchMock)).toEqual({
      Authorization: 'Bearer test-anonymous-token',
      'Content-Type': 'application/json',
    });
  });

  it('signs in with no identity at all, so an old token cannot get in the way', async () => {
    setSession({ login: 'janek', token: 'old' });
    const fetchMock = stub();

    await apiPostPublic('/api/accounts/login', { login: 'x' }, ANY);

    expect(headersOf(fetchMock)).toEqual({ 'Content-Type': 'application/json' });
  });

  it('signs out when the server says the session is no longer valid', async () => {
    setSession({ login: 'janek', token: 'old' });
    stub(jsonResponse({ code: 'INVALID_SESSION', message: 'x' }, 401));

    await expect(apiPost('/api/reservations', {}, ANY)).rejects.toBeInstanceOf(ApiError);

    expect(getSession()).toBeNull();
  });

  it('stays signed in after other errors', async () => {
    setSession({ login: 'janek', token: 'tok' });
    stub(jsonResponse({ code: 'INTERNAL_ERROR', message: 'x' }, 500));

    await expect(apiPost('/api/reservations', {}, ANY)).rejects.toBeInstanceOf(ApiError);

    expect(getSession()).not.toBeNull();
  });
});

describe('the anonymous token', () => {
  const noToken = () => {
    setAnonymousToken(null);
    resetAnonymousCache();
  };

  it('is asked of the server by the first call of a browser that has none, and kept', async () => {
    noToken();
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) =>
      url.endsWith('/anonymous') ? jsonResponse({ token: 'fresh' }, 201) : jsonResponse({}),
    );
    vi.stubGlobal('fetch', fetchMock);

    await apiGet('/api/reservations', ANY, undefined, true);
    await apiGet('/api/reservations', ANY, undefined, true);

    expect(fetchMock.mock.calls.map(([url]) => url as string)).toEqual([
      'http://localhost:3001/api/accounts/anonymous',
      'http://localhost:3001/api/reservations',
      'http://localhost:3001/api/reservations',
    ]);
    expect(fetchMock.mock.calls[0]![1]!.method).toBe('POST');
    expect(fetchMock.mock.calls[1]![1]!.headers).toEqual({ Authorization: 'Bearer fresh' });
    expect(getAnonymousToken()).toBe('fresh');
    expect(localStorage.getItem('ev-charging-anonymous-token')).toBe('fresh');
  });

  it('is asked for only once when several calls start together', async () => {
    noToken();
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith('/anonymous') ? jsonResponse({ token: 'fresh' }, 201) : jsonResponse({}),
    );
    vi.stubGlobal('fetch', fetchMock);

    await Promise.all([
      apiGet('/api/reservations', ANY, undefined, true),
      apiGet('/api/reservations/calendar', ANY, undefined, true),
    ]);

    expect(fetchMock.mock.calls.filter(([url]) => (url as string).endsWith('/anonymous'))).toHaveLength(1);
  });

  it('is replaced once when the server no longer accepts it', async () => {
    setAnonymousToken('old');
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/anonymous')) return jsonResponse({ token: 'fresh' }, 201);
      const sent = (init?.headers as Record<string, string>)['Authorization'];
      return sent === 'Bearer fresh'
        ? jsonResponse({})
        : jsonResponse({ code: 'INVALID_SESSION', message: 'x' }, 401);
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiGet('/api/reservations', ANY, undefined, true)).resolves.toEqual({});

    expect(getAnonymousToken()).toBe('fresh');
  });

  it('does not loop when even the new token is refused', async () => {
    setAnonymousToken('old');
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith('/anonymous')
        ? jsonResponse({ token: 'fresh' }, 201)
        : jsonResponse({ code: 'INVALID_SESSION', message: 'x' }, 401),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiGet('/api/reservations', ANY, undefined, true)).rejects.toBeInstanceOf(ApiError);

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('is forgotten with setAnonymousToken(null), so the next call asks for a new one', () => {
    setAnonymousToken('abc');
    expect(getAnonymousToken()).toBe('abc');

    setAnonymousToken(null);

    expect(getAnonymousToken()).toBeNull();
    expect(localStorage.getItem('ev-charging-anonymous-token')).toBeNull();
  });

  it('removes the id that older versions kept in the browser', () => {
    localStorage.setItem('ev-charging-user-id', 'legacy');

    setAnonymousToken('abc');

    expect(localStorage.getItem('ev-charging-user-id')).toBeNull();
  });
});
