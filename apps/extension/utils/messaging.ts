import type { DetectedTicket, SendResult, TaskDraft, Ticket, TrackerAccount } from '@t2tm/core';
import { browser } from '#imports';

export interface PageState {
  detected: DetectedTicket | null;
  ticket: Ticket | null;
  trackerAccount: TrackerAccount | null;
  sourceId: string | null;
  discovered?: boolean;
}

export type Msg =
  | { type: 'page:state' }
  | { type: 'page:openUrl'; url: string }
  | { type: 'page:quickSend' }
  | { type: 'page:togglePanel' }
  | { type: 'settings:open' }
  | { type: 'task:send'; ticket: Ticket; task: TaskDraft; sinkAccountId: string; tabId?: number }
  | { type: 'sink:verify'; sinkAccountId: string }
  | { type: 'instances:register'; sourceId: string; host: string };

export type Reply<M extends Msg> =
  M extends { type: 'page:state' } ? PageState :
  M extends { type: 'task:send' } ? SendResult :
  M extends { type: 'sink:verify' } ? { ok: boolean; message: string } :
  M extends { type: 'instances:register' } ? { ok: boolean; message: string } :
  { ok: true };

export function sendToBackground<M extends Msg>(msg: M): Promise<Reply<M>> {
  return browser.runtime.sendMessage(msg) as Promise<Reply<M>>;
}

export function sendToTab<M extends Msg>(tabId: number, msg: M): Promise<Reply<M>> {
  return browser.tabs.sendMessage(tabId, msg) as Promise<Reply<M>>;
}

export function onMessage(handler: (msg: Msg, sender: Browser.runtime.MessageSender) => Promise<unknown> | unknown) {
  browser.runtime.onMessage.addListener((msg: Msg, sender, sendResponse) => {
    Promise.resolve(handler(msg, sender)).then(sendResponse, (e: unknown) => sendResponse({ kind: 'error', message: String((e as Error)?.message ?? e) }));
    return true;
  });
}
