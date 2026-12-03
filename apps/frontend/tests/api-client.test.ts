import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiGet } from '../src/api/client';
import { jsonResponse } from './fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiGet', () => {
  it('requests the configured base URL plus path and returns parsed JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiGet<{ ok: boolean }>('/api/test');

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3001/api/test', expect.anything());
  });

  it('turns a standard error body into an ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ code: 'UPSTREAM_ERROR', message: 'Provider down' }, 502),
      ),
    );

    const error = await apiGet('/api/test').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'UPSTREAM_ERROR', message: 'Provider down', status: 502 });
  });

  it('falls back to INTERNAL_ERROR when the error body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 503 })),
    );

    const error = await apiGet('/api/test').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'INTERNAL_ERROR', status: 503 });
  });

  it('falls back to INTERNAL_ERROR when the JSON body has no code and message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ oops: 1 }, 500)));

    const error = await apiGet('/api/test').catch((e: unknown) => e);

    expect(error).toMatchObject({ code: 'INTERNAL_ERROR', status: 500 });
  });

  it('reports NETWORK_ERROR when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const error = await apiGet('/api/test').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
  });

  it('rethrows aborts untouched', async () => {
    const abort = new DOMException('Aborted', 'AbortError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort));

    await expect(apiGet('/api/test')).rejects.toBe(abort);
  });
});
