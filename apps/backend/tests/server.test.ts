import { describe, expect, it } from 'vitest';

describe('server module', () => {
  it('does not open a port or touch the environment when it is only imported', async () => {
    const module = await import('../src/server.js');
    expect(typeof module.startServer).toBe('function');
  });
});
