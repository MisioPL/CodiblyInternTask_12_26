import { z } from 'zod';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, REQUEST_TIMEOUT_MS, apiGet } from '../src/api/client';
import { jsonResponse, ANY } from './fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiGet', () => {
  it('requests the configured base URL plus path and returns parsed JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiGet('/api/test', z.object({ ok: z.boolean() }));

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3001/api/test', expect.anything());
  });

  it('turns a standard error body into an ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ code: 'UPSTREAM_ERROR', message: 'Provider down' }, 502)),
    );

    const error = await apiGet('/api/test', ANY).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'UPSTREAM_ERROR', message: 'Provider down', status: 502 });
  });

  it('falls back to INTERNAL_ERROR when the error body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 503 })),
    );

    const error = await apiGet('/api/test', ANY).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'INTERNAL_ERROR', status: 503 });
  });

  it('falls back to INTERNAL_ERROR when the JSON body has no code and message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ oops: 1 }, 500)));

    const error = await apiGet('/api/test', ANY).catch((e: unknown) => e);

    expect(error).toMatchObject({ code: 'INTERNAL_ERROR', status: 500 });
  });

  describe('the deadline', () => {
    // A server that never answers: the call only ends when its signal is aborted.
    const silentServer = () =>
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            const abort = () => {
              reject(new DOMException('aborted', 'AbortError'));
            };
            // Like the real fetch: a signal that is already aborted ends the call at once.
            if (init?.signal?.aborted) abort();
            init?.signal?.addEventListener('abort', abort);
          }),
      );

    afterEach(() => {
      vi.useRealTimers();
    });

    it('gives up with TIMEOUT when the server does not answer in time', async () => {
      vi.useFakeTimers();
      vi.stubGlobal('fetch', silentServer());

      const result = apiGet('/api/test', ANY).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);

      expect(await result).toMatchObject({ code: 'TIMEOUT', status: 0 });
    });

    it('waits for a slow server that answers before the deadline', async () => {
      vi.useFakeTimers();
      vi.stubGlobal(
        'fetch',
        vi.fn(
          () =>
            new Promise<Response>((resolve) => {
              setTimeout(() => {
                resolve(jsonResponse({ ok: true }));
              }, REQUEST_TIMEOUT_MS - 1000);
            }),
        ),
      );

      const result = apiGet('/api/test', ANY);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1000);

      await expect(result).resolves.toEqual({ ok: true });
    });

    it('keeps an abort by the caller apart from a timeout', async () => {
      vi.stubGlobal('fetch', silentServer());
      const controller = new AbortController();

      const result = apiGet('/api/test', ANY, controller.signal).catch((e: unknown) => e);
      controller.abort();

      expect(await result).toMatchObject({ name: 'AbortError' });
    });

    it('does not start a call whose signal is already aborted', async () => {
      const fetchMock = silentServer();
      vi.stubGlobal('fetch', fetchMock);
      const controller = new AbortController();
      controller.abort();

      const error = await apiGet('/api/test', ANY, controller.signal).catch((e: unknown) => e);

      expect(error).toMatchObject({ name: 'AbortError' });
    });
  });

  it('reports NETWORK_ERROR when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const error = await apiGet('/api/test', ANY).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
  });

  it('rethrows aborts untouched', async () => {
    const abort = new DOMException('Aborted', 'AbortError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort));

    await expect(apiGet('/api/test', ANY)).rejects.toBe(abort);
  });

  describe('a response that does not look as expected', () => {
    const shape = z.object({ ok: z.boolean() });

    it('is an INVALID_RESPONSE error, not data', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ok: 'yes' })));

      const error = await apiGet('/api/test', shape).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ code: 'INVALID_RESPONSE', status: 200 });
    });

    it('is also an error when a field is missing', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({})));

      await expect(apiGet('/api/test', shape)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    });

    it('is an error when the body is not JSON', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html></html>', { status: 200 })));

      await expect(apiGet('/api/test', shape)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    });

    it('lets through a field the client does not know, and leaves it out', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ok: true, added: 1 })));

      expect(await apiGet('/api/test', shape)).toEqual({ ok: true });
    });
  });
});
