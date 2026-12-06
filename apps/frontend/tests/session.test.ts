import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiGet, apiPost, apiPostAnonymous, apiPostPublic } from '../src/api/client';
import { getSession, resetSessionCache, setSession } from '../src/lib/session';
import { getUserId, resetUserId } from '../src/lib/userId';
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

  it('keeps sending the browser id when there is no session', async () => {
    const fetchMock = stub();

    await apiGet('/api/reservations', ANY, undefined, true);

    expect(headersOf(fetchMock)['X-User-Id']).toBe(getUserId());
    expect(headersOf(fetchMock)).not.toHaveProperty('Authorization');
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

    expect(headersOf(fetchMock)['X-User-Id']).toBe(getUserId());
    expect(headersOf(fetchMock)).not.toHaveProperty('Authorization');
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

describe('resetUserId', () => {
  it('takes a new identity and keeps it', () => {
    const before = getUserId();

    const after = resetUserId();

    expect(after).not.toBe(before);
    expect(getUserId()).toBe(after);
    expect(localStorage.getItem('ev-charging-user-id')).toBe(after);
  });
});
