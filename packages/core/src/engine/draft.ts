import type { SinkAccount, TrackerAccount } from '../domain/account';
import type { TaskDraft } from '../domain/task';
import type { Ticket } from '../domain/ticket';
import { render } from '../template/render';
import type { TaskTemplate } from '../template/types';
import { ticketVars } from '../template/vars';
import { resolveDefaults, unique } from './defaults';

function normaliseTags(tags: readonly string[]): string[] {
  return unique(tags.map((tag) => tag.trim().replace(/\s+/g, '-')).filter((tag) => tag !== ''));
}

export function buildDraft(
  ticket: Ticket,
  tracker: TrackerAccount | null,
  sink: SinkAccount | null,
  template: TaskTemplate,
  now: Date = new Date(),
): TaskDraft {
  const vars = ticketVars(ticket, now);
  const defaults = resolveDefaults(tracker, sink);
  const level = ticket.priority?.level;
  return {
    title: render(template.title, vars),
    note: render(template.note, vars),
    url: ticket.url,
    tags: normaliseTags([...template.tags.map((tag) => render(tag, vars)), ...defaults.tags]),
    ...(defaults.project !== undefined && { project: defaults.project }),
    ...(template.carryDueDate && ticket.dueDate !== undefined && { dueDate: ticket.dueDate }),
    ...(template.carryPriority && level !== undefined && { priority: level }),
    flagged: false,
    origin: { source: ticket.source, instance: ticket.instance, key: ticket.key, fetchedAt: ticket.fetchedAt },
  };
}
