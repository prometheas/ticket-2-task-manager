import type { SinkAccount, TaskTemplate, TrackerAccount } from '@t2tm/core';
import { DEFAULT_TEMPLATE } from '@t2tm/core';
import { storage } from '#imports';

export interface HistoryEntry {
  id: string;
  at: string;
  ticketKey: string;
  ticketUrl: string;
  title: string;
  sinkAccountId: string;
  sinkLabel: string;
  result: 'created' | 'open-url' | 'error';
  message: string;
  resultUrl?: string;
}

export interface Prefs {
  lastSinkAccountId?: string;
  quickSend: boolean;
  showPagePanel: boolean;
}

export const trackerAccounts = storage.defineItem<TrackerAccount[]>('local:trackerAccounts', { fallback: [] });
export const sinkAccounts = storage.defineItem<SinkAccount[]>('local:sinkAccounts', { fallback: [] });
export const templates = storage.defineItem<TaskTemplate[]>('local:templates', { fallback: [DEFAULT_TEMPLATE] });
export const history = storage.defineItem<HistoryEntry[]>('local:history', { fallback: [] });
export const prefs = storage.defineItem<Prefs>('local:prefs', { fallback: { quickSend: true, showPagePanel: true } });
/** Extra Jira hosts the user added by hand (self-hosted, custom domains). */
export const customInstances = storage.defineItem<Record<string, string[]>>('local:customInstances', { fallback: {} });

export async function pushHistory(entry: HistoryEntry) {
  const list = await history.getValue();
  await history.setValue([entry, ...list].slice(0, 50));
}
