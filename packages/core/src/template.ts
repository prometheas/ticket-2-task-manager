import type { TaskDraft } from './task';
import type { Ticket } from './ticket';

export interface TaskTemplate {
  id: string;
  name: string;
  title: string;
  note: string;
  /** Tags to add, each may itself contain placeholders. */
  tags: string[];
  carryDueDate: boolean;
}

export const DEFAULT_TEMPLATE: TaskTemplate = {
  id: 'default',
  name: 'Default',
  title: '{{key}}: {{title}}',
  note: '{{url}}\n\nStatus: {{status}}\nAssignee: {{assignee}}\n\n{{description}}',
  tags: ['{{project}}'],
  carryDueDate: true,
};

export const PLACEHOLDERS: { key: string; help: string }[] = [
  { key: 'key', help: 'Ticket key, e.g. ACME-123' },
  { key: 'title', help: 'Ticket title' },
  { key: 'url', help: 'Link back to the ticket' },
  { key: 'status', help: 'Workflow status' },
  { key: 'type', help: 'Issue type (Bug, Story, ...)' },
  { key: 'priority', help: 'Priority' },
  { key: 'assignee', help: 'Assignee display name' },
  { key: 'reporter', help: 'Reporter display name' },
  { key: 'project', help: 'Project key' },
  { key: 'projectName', help: 'Project name' },
  { key: 'labels', help: 'Labels, comma separated' },
  { key: 'instance', help: 'Tracker host' },
  { key: 'description', help: 'Description as plain text' },
];

export function ticketVars(t: Ticket): Record<string, string> {
  return {
    key: t.key,
    title: t.title,
    url: t.url,
    status: t.status ?? '',
    type: t.type ?? '',
    priority: t.priority ?? '',
    assignee: t.assignee?.name ?? '',
    reporter: t.reporter?.name ?? '',
    project: t.project?.key ?? '',
    projectName: t.project?.name ?? t.project?.key ?? '',
    labels: t.labels.join(', '),
    instance: t.instance,
    description: t.description ?? '',
    dueDate: t.dueDate ?? '',
  };
}

export function render(template: string, vars: Record<string, string>): string {
  return template
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => vars[k] ?? '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function applyTemplate(
  ticket: Ticket,
  template: TaskTemplate,
  extra: { tags?: string[]; project?: string } = {},
): TaskDraft {
  const vars = ticketVars(ticket);
  const tags = [...template.tags, ...(extra.tags ?? [])]
    .map((t) => render(t, vars))
    .map((t) => t.replace(/\s+/g, '-'))
    .filter(Boolean);
  return {
    title: render(template.title, vars),
    note: render(template.note, vars),
    dueDate: template.carryDueDate ? ticket.dueDate : undefined,
    url: ticket.url,
    tags: Array.from(new Set(tags)),
    project: extra.project,
    flagged: false,
  };
}
