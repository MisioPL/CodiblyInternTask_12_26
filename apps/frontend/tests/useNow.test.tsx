import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNow } from '../src/lib/useNow';

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-05T12:00:00Z') });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useNow', () => {
  it('starts at the current time', () => {
    const { result } = renderHook(() => useNow());

    expect(result.current.toISOString()).toBe('2026-12-05T12:00:00.000Z');
  });

  it('moves on every minute by default', () => {
    const { result } = renderHook(() => useNow());

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(result.current.toISOString()).toBe('2026-12-05T12:01:00.000Z');
  });

  it('does not move before the interval has passed', () => {
    const { result } = renderHook(() => useNow(60_000));

    act(() => {
      vi.advanceTimersByTime(59_000);
    });

    expect(result.current.toISOString()).toBe('2026-12-05T12:00:00.000Z');
  });

  it('follows a shorter interval too', () => {
    const { result } = renderHook(() => useNow(1_000));

    act(() => {
      vi.advanceTimersByTime(3_000);
    });

    expect(result.current.toISOString()).toBe('2026-12-05T12:00:03.000Z');
  });

  it('stops its timer when it is no longer shown', () => {
    const { unmount } = renderHook(() => useNow());

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
