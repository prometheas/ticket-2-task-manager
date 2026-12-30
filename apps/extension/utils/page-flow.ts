import {
  DEFAULT_TEMPLATE,
  resolveDefaults,
  type Delivery,
  type Detected,
  type SinkAccount,
  type TaskTemplate,
  type TrackerAccount,
} from '@t2tm/core';
import type { Prefs } from './storage';

/** Tracker default, else last used, else first. Ids of deleted accounts are skipped. */
export function pickDefaultSink(
  sinks: readonly SinkAccount[],
  tracker: TrackerAccount | null,
  prefs: Prefs,
): SinkAccount | null {
  const byId = (id: string | undefined) => sinks.find((sink) => sink.id === id);
  return (
    byId(tracker?.defaults.sinkAccountId) ?? byId(prefs.lastSinkAccountId) ?? sinks[0] ?? null
  );
}

export function templateFor(
  templates: readonly TaskTemplate[],
  tracker: TrackerAccount | null,
  sink: SinkAccount | null,
): TaskTemplate {
  const byId = (id: string) => templates.find((template) => template.id === id);
  const { templateId } = resolveDefaults(tracker, sink);
  return byId(templateId) ?? byId('default') ?? templates[0] ?? DEFAULT_TEMPLATE;
}

export function shouldRefresh(prev: Detected | null, next: Detected | null): boolean {
  return next !== null && prev?.url !== next.url;
}

export function deliveryNotice(delivery: Delivery, sinkName: string): string {
  switch (delivery) {
    case 'api':
      return `Created in ${sinkName}.`;
    case 'url-scheme':
      return `Handed to ${sinkName}. Delivery cannot be confirmed from here.`;
    case 'mail':
      return `Opened your mail app for ${sinkName}. Send the message to finish.`;
  }
}
