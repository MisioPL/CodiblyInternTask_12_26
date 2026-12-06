import { afterEach, describe, expect, it, vi } from 'vitest';
import { installGlobalErrorHandlers } from '../src/lib/globalErrors';

function setup() {
  const report = vi.fn();
  const remove = installGlobalErrorHandlers(window, report);
  return { report, remove };
}

describe('installGlobalErrorHandlers', () => {
  const removers: (() => void)[] = [];
  afterEach(() => removers.splice(0).forEach((remove) => remove()));

  it('reports an error thrown outside React, with the error itself', () => {
    const { report, remove } = setup();
    removers.push(remove);
    const error = new Error('timer callback failed');

    window.dispatchEvent(new ErrorEvent('error', { error, message: 'timer callback failed' }));

    expect(report).toHaveBeenCalledWith('Uncaught error', error);
  });

  it('reports a promise nobody caught, with its reason', () => {
    const { report, remove } = setup();
    removers.push(remove);
    const reason = new Error('nobody awaited me');
    const event = new Event('unhandledrejection') as PromiseRejectionEvent;
    Object.assign(event, { reason });

    window.dispatchEvent(event);

    expect(report).toHaveBeenCalledWith('Unhandled promise rejection', reason);
  });

  it('stops reporting once the handlers are taken off', () => {
    const { report, remove } = setup();

    remove();
    // Nobody handles it any more, so the test marks it as handled for the test runner.
    window.addEventListener('error', (event) => event.preventDefault(), { once: true });
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('late'), message: 'late' }));

    expect(report).not.toHaveBeenCalled();
  });
});
