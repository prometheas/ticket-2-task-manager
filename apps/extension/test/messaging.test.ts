import type { Msg } from '@t2tm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { onMessage, sendToBackground } from '../utils/messaging';

// fake-browser's sendMessage passes no sendResponse and resolves with the listener's return
// value, so deliver the way a real browser does: the reply arrives through sendResponse.
function deliver(msg: unknown): Promise<unknown> {
  // The typings omit sendResponse, though trigger forwards every argument to the listeners.
  const event = fakeBrowser.runtime.onMessage as unknown as {
    trigger(...args: unknown[]): Promise<unknown>;
  };
  return new Promise((resolve) => {
    void event.trigger(msg, {}, resolve);
  });
}

const settingsOpen: Msg = { type: 'settings:open' };

describe('messaging', () => {
  beforeEach(() => fakeBrowser.reset());
  afterEach(() => vi.restoreAllMocks());

  it('replies with an error result when the handler rejects', async () => {
    onMessage(async () => {
      throw new Error('boom');
    });

    await expect(deliver(settingsOpen)).resolves.toEqual({
      kind: 'error',
      message: 'boom',
      retryable: false,
    });
  });

  it('stringifies a rejection that is not an Error', async () => {
    onMessage(() => Promise.reject('nope'));

    await expect(deliver(settingsOpen)).resolves.toMatchObject({ message: 'nope' });
  });

  it('keeps the reply channel open by returning true', async () => {
    onMessage(async () => ({ ok: true }));

    await expect(fakeBrowser.runtime.sendMessage(settingsOpen)).resolves.toBe(true);
  });

  it('resolves sendToBackground with the handler result', async () => {
    const handler = vi.fn(async () => ({ ok: true }));
    onMessage(handler);
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(deliver);

    await expect(sendToBackground(settingsOpen)).resolves.toEqual({ ok: true });
    expect(handler).toHaveBeenCalledWith(settingsOpen, {});
  });
});
