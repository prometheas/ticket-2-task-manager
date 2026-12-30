import type { Msg, Reply } from '@t2tm/core';
import { browser, type Browser } from '#imports';

export function sendToBackground<M extends Msg>(msg: M): Promise<Reply<M>> {
  return browser.runtime.sendMessage(msg);
}

export function onMessage(
  handler: (msg: Msg, sender: Browser.runtime.MessageSender) => Promise<unknown>,
): void {
  browser.runtime.onMessage.addListener((msg: Msg, sender, sendResponse) => {
    handler(msg, sender).then(sendResponse, (e: unknown) => {
      const message = e instanceof Error ? e.message : String(e);
      sendResponse({ kind: 'error', message, retryable: false });
    });
    // Keeps the reply channel open until sendResponse runs.
    return true;
  });
}
