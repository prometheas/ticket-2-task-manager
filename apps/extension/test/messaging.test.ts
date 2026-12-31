import type { Detected, Msg, TaskDraft, Ticket } from '@t2tm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { BackgroundError, isExtensionSender, onMessage, sendToBackground } from '../utils/messaging';

// fake-browser 2 (WXT 0.21) delivers sendMessage like a real browser: the listener's reply
// arrives through sendResponse and becomes the sendMessage result.
const deliver = (msg: Msg) => fakeBrowser.runtime.sendMessage(msg);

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

  it('delivers the async reply through sendResponse', async () => {
    onMessage(async () => ({ ok: true }));

    await expect(deliver(settingsOpen)).resolves.toEqual({ ok: true });
  });

  it('resolves sendToBackground with the handler result', async () => {
    const handler = vi.fn(async () => ({ ok: true }));
    onMessage(handler);

    await expect(sendToBackground(settingsOpen)).resolves.toEqual({ ok: true });
    expect(handler).toHaveBeenCalledWith(settingsOpen, {});
  });

  const errorReply = { kind: 'error', message: 'boom', retryable: false };
  const replyWith = (reply: unknown) =>
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(async () => reply);

  it('throws a BackgroundError for an error reply to ticket:resolve', async () => {
    replyWith(errorReply);
    const sent = sendToBackground({
      type: 'ticket:resolve',
      sourceId: 'src',
      detected: {} as Detected,
      page: {},
    });

    await expect(sent).rejects.toBeInstanceOf(BackgroundError);
    await expect(sent).rejects.toMatchObject({
      name: 'BackgroundError',
      message: 'boom',
      retryable: false,
    });
  });

  it('returns an error reply to task:send unchanged', async () => {
    replyWith(errorReply);

    await expect(
      sendToBackground({
        type: 'task:send',
        ticket: {} as Ticket,
        draft: {} as TaskDraft,
        sinkAccountId: 'snk',
      }),
    ).resolves.toEqual(errorReply);
  });
});

describe('isExtensionSender', () => {
  const own = 'chrome-extension://abc/';

  it('accepts Firefox and Safari extension pages against their own base URL', () => {
    expect(isExtensionSender({ url: 'moz-extension://1f2e-3d4c/options.html' }, 'moz-extension://1f2e-3d4c/')).toBe(true);
    expect(isExtensionSender({ url: 'safari-web-extension://ABCD-1234/options.html' }, 'safari-web-extension://ABCD-1234/')).toBe(true);
    expect(isExtensionSender({ url: 'moz-extension://other/options.html' }, 'moz-extension://1f2e-3d4c/')).toBe(false);
  });

  it('accepts an extension page', () => {
    expect(isExtensionSender({ url: 'chrome-extension://abc/options.html' }, own)).toBe(true);
  });

  it('rejects web pages, other extensions and a missing url', () => {
    expect(isExtensionSender({ url: 'https://acme.atlassian.net/browse/A-1' }, own)).toBe(false);
    expect(isExtensionSender({ url: 'chrome-extension://other/options.html' }, own)).toBe(false);
    expect(isExtensionSender({}, own)).toBe(false);
  });
});
