import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach } from 'vitest';
import { setAnonymousToken } from '../src/lib/anonymousSession';

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

globalThis.ResizeObserver = ResizeObserverStub;

// The chosen time zone and the anonymous token live in localStorage; every test starts clean, as a
// browser that already has its anonymous token (the call that fetches one is tested on its own).
beforeEach(() => {
  setAnonymousToken('test-anonymous-token');
});

afterEach(() => {
  localStorage.clear();
});
