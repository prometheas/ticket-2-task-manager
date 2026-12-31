import { describe, expect, it } from 'vitest';
import { createLock } from '../utils/lock';

function deferred() {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Drain pending microtasks without timers.
async function settle() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

describe('createLock', () => {
  it('runs calls in order, one at a time', async () => {
    const lock = createLock();
    const events: string[] = [];
    const first = deferred();
    const second = deferred();

    const a = lock(async () => {
      events.push('a:start');
      await first.promise;
      events.push('a:end');
    });
    const b = lock(async () => {
      events.push('b:start');
      await second.promise;
      events.push('b:end');
    });

    await settle();
    expect(events).toEqual(['a:start']);

    first.resolve();
    await a;
    await settle();
    expect(events).toEqual(['a:start', 'a:end', 'b:start']);

    second.resolve();
    await b;
    expect(events).toEqual(['a:start', 'a:end', 'b:start', 'b:end']);
  });

  it('a rejection propagates to its caller and does not block the next call', async () => {
    const lock = createLock();
    const failing = lock(async () => {
      throw new Error('boom');
    });
    const next = lock(async () => 'ok');

    await expect(failing).rejects.toThrow('boom');
    await expect(next).resolves.toBe('ok');
  });
});
