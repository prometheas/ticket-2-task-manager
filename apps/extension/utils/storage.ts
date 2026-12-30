import {
  DEFAULT_TEMPLATE,
  type SinkAccount,
  type TaskTemplate,
  type TrackerAccount,
} from '@t2tm/core';
import { storage } from '#imports';

export interface Prefs {
  lastSinkAccountId?: string;
}

export const trackerAccounts = storage.defineItem<TrackerAccount[]>('local:trackerAccounts', {
  fallback: [],
});

export const sinkAccounts = storage.defineItem<SinkAccount[]>('local:sinkAccounts', {
  fallback: [],
});

export const templates = storage.defineItem<TaskTemplate[]>('local:templates', {
  fallback: [DEFAULT_TEMPLATE],
});

export const prefs = storage.defineItem<Prefs>('local:prefs', { fallback: {} });
