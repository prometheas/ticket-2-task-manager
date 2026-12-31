import type { Msg, Reply, SendResult } from '@t2tm/core';
import { browser, type Browser } from '#imports';

type ErrorReply = Extract<SendResult, { kind: 'error' }>;

export class BackgroundError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = 'BackgroundError';
    this.retryable = retryable;
  }
}

function isErrorReply(reply: unknown): reply is ErrorReply {
  return typeof reply === 'object' && reply !== null && 'kind' in reply && reply.kind === 'error';
}

/** Rejects with BackgroundError on an error reply, except for task:send, whose result carries it. */
export async function sendToBackground<M extends Msg>(msg: M): Promise<Reply<M>> {
  const reply: unknown = await browser.runtime.sendMessage(msg);
  if (msg.type !== 'task:send' && isErrorReply(reply)) {
    throw new BackgroundError(reply.message, reply.retryable ?? false);
  }
  return reply as Reply<M>;
}

/**
 * Whether a message came from one of the extension's own pages, not a content script.
 * Compares scheme and host: `URL.origin` is opaque for extension schemes outside browsers.
 */
export function isExtensionSender(
  sender: Browser.runtime.MessageSender,
  extensionUrl: string,
): boolean {
  if (!sender.url) return false;
  const from = new URL(sender.url);
  const own = new URL(extensionUrl);
  return from.protocol === own.protocol && from.host === own.host;
}

export function onMessage(
  handler: (msg: Msg, sender: Browser.runtime.MessageSender) => Promise<unknown>,
): void {
  browser.runtime.onMessage.addListener((msg: Msg, sender, sendResponse) => {
    handler(msg, sender).then(sendResponse, (e: unknown) => {
      const message = e instanceof Error ? e.message : String(e);
      sendResponse({ kind: 'error', message, retryable: false } satisfies ErrorReply);
    });
    // Keeps the reply channel open until sendResponse runs.
    return true;
  });
}
