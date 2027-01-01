import {
  buildDraft,
  DEFAULT_TEMPLATE,
  parse,
  resolveDefaults,
  TemplateError,
  type Delivery,
  type Detected,
  type SinkAccount,
  type TaskDraft,
  type TaskTemplate,
  type Ticket,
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

/** False while a section tag is unclosed or stray; such a template cannot build a draft. */
export function templateParses(template: TaskTemplate): boolean {
  try {
    [template.title, template.note, ...template.tags].forEach(parse);
    return true;
  } catch (e) {
    if (e instanceof TemplateError) return false;
    throw e;
  }
}

/** Why a template may not be stored yet, or `ok` when it may. The name is checked first. */
export function templateSavable(
  template: TaskTemplate,
): { ok: true } | { ok: false; reason: string } {
  if (template.name.trim() === '') return { ok: false, reason: 'Name is empty.' };
  if (!templateParses(template)) return { ok: false, reason: 'Template does not parse.' };
  return { ok: true };
}

/** Same fields apart from `id`. */
export function sameTemplateContent(a: TaskTemplate, b: TaskTemplate): boolean {
  return (
    a.name === b.name &&
    a.title === b.title &&
    a.note === b.note &&
    a.carryDueDate === b.carryDueDate &&
    a.carryPriority === b.carryPriority &&
    a.tags.length === b.tags.length &&
    a.tags.every((tag, i) => tag === b.tags[i])
  );
}

/** `buildDraft`, falling back to the default template when a stored one does not parse. */
export function safeBuildDraft(
  ticket: Ticket,
  tracker: TrackerAccount | null,
  sink: SinkAccount | null,
  template: TaskTemplate,
  now?: Date,
): { draft: TaskDraft; fallbackNotice?: string } {
  try {
    return { draft: buildDraft(ticket, tracker, sink, template, now) };
  } catch (e) {
    if (!(e instanceof TemplateError)) throw e;
    return {
      draft: buildDraft(ticket, tracker, sink, DEFAULT_TEMPLATE, now),
      fallbackNotice: `Template "${template.name}" is broken (${e.message}). Using the default template.`,
    };
  }
}

export function shouldRefresh(prev: Detected | null, next: Detected | null): boolean {
  return next !== null && prev?.url !== next.url;
}

/**
 * Changes when the panel's draft has to be rebuilt, which discards the user's edits. The origin
 * stamp is left out: its fetch time is new on every read of an unchanged ticket.
 */
export function draftKey(sinkId: string | undefined, base: TaskDraft | null): string {
  return JSON.stringify([sinkId, base && { ...base, origin: undefined }]);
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
