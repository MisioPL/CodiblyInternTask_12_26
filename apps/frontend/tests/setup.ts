import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

globalThis.ResizeObserver = ResizeObserverStub;

// The chosen time zone and the anonymous user id live in localStorage; every test starts clean.
afterEach(() => {
  localStorage.clear();
});
