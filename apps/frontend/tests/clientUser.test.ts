import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiDelete, apiGet, apiPost } from '../src/api/client';
import { jsonResponse, ANY } from './fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});

const headersOf = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls[0]![1].headers as Record<string, string>;

describe('API client, user-scoped calls', () => {
  it('sends no Authorization on plain GETs (avoids a preflight)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await apiGet('/api/energy/mix', ANY);

    expect(headersOf(fetchMock)).not.toHaveProperty('Authorization');
  });

  it('sends the anonymous token when asked', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await apiGet('/api/reservations', ANY, undefined, true);

    expect(headersOf(fetchMock)['Authorization']).toBe('Bearer test-anonymous-token');
  });

  it('POSTs JSON with the user id', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'r1' }, 201));
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiPost('/api/reservations', { chargerId: 'c1', hours: 2 }, ANY);

    expect(result).toEqual({ id: 'r1' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://localhost:3001/api/reservations');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ chargerId: 'c1', hours: 2 }));
    expect(headersOf(fetchMock)['Content-Type']).toBe('application/json');
    expect(headersOf(fetchMock)['Authorization']).toBe('Bearer test-anonymous-token');
  });

  it('DELETEs and accepts an empty 204 response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiDelete('/api/reservations/r1')).resolves.toBeUndefined();

    expect(fetchMock.mock.calls[0]![1].method).toBe('DELETE');
    expect(headersOf(fetchMock)['Authorization']).toBe('Bearer test-anonymous-token');
  });

  it('keeps error details such as suggestions', async () => {
    const body = { code: 'SLOT_TAKEN', message: 'taken', details: { suggestions: [1] } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(body, 409)));

    const error = await apiPost('/api/reservations', {}, ANY).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'SLOT_TAKEN', status: 409, details: { suggestions: [1] } });
  });
});
