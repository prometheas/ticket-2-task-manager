import type { SinkAccount, TaskDraft, Ticket, TrackerAccount } from '@t2tm/core';
import { applyTemplate, newId } from '@t2tm/core';
import { registry } from './registry';
import { prefs, sinkAccounts, templates, trackerAccounts } from './storage';

/** Which sink account should a ticket go to by default? */
export async function pickDefaultSink(tracker: TrackerAccount | null): Promise<SinkAccount | null> {
  const sinks = await sinkAccounts.getValue();
  if (sinks.length === 0) return null;
  const p = await prefs.getValue();
  const byId = (id?: string) => sinks.find((s) => s.id === id);
  return byId(tracker?.defaults.sinkAccountId) ?? byId(p.lastSinkAccountId) ?? sinks[0] ?? null;
}

/** Build the editable draft from ticket + tracker defaults + sink defaults + template. */
export async function buildDraft(ticket: Ticket, tracker: TrackerAccount | null, sink: SinkAccount | null): Promise<TaskDraft> {
  const all = await templates.getValue();
  const templateId = tracker?.defaults.templateId ?? sink?.defaults.templateId;
  const template = all.find((t) => t.id === templateId) ?? all[0]!;
  const tags = [...(tracker?.defaults.tags ?? []), ...(sink?.defaults.tags ?? [])];
  const project = tracker?.defaults.project || sink?.defaults.project;
  return applyTemplate(ticket, template, { tags, project });
}

/** Find or create the tracker account for (source, instance). Returns whether it was just discovered. */
export async function ensureTrackerAccount(
  sourceId: string,
  instance: string,
  identify: () => Promise<TrackerAccount['identity'] | null | undefined>,
): Promise<{ account: TrackerAccount; discovered: boolean }> {
  const list = await trackerAccounts.getValue();
  const existing = list.find((a) => a.sourceId === sourceId && a.instance === instance);
  const now = new Date().toISOString();
  if (existing) {
    existing.lastSeenAt = now;
    if (!existing.identity) existing.identity = (await identify()) ?? undefined;
    await trackerAccounts.setValue(list);
    return { account: existing, discovered: false };
  }
  const identity = (await identify()) ?? undefined;
  const source = registry.source(sourceId);
  const account: TrackerAccount = {
    id: newId('trk'),
    sourceId,
    instance,
    label: instance === 'github.com' ? `GitHub${identity ? ` (${identity.name})` : ''}` : `${source.name} · ${instance}`,
    identity,
    settings: {},
    defaults: {},
    discoveredAt: now,
    lastSeenAt: now,
  };
  await trackerAccounts.setValue([...list, account]);
  return { account, discovered: true };
}

export function sinkLabel(s: SinkAccount): string {
  return `${registry.sink(s.sinkId).glyph} ${s.label}`;
}
