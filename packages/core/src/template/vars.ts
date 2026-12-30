import type { Ticket } from '../domain/ticket';

/** The calendar date where the user is, which `toISOString` (UTC) is not. */
function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function ticketVars(t: Ticket, now: Date = new Date()): Record<string, string> {
  return {
    key: t.key,
    title: t.title,
    url: t.url,
    status: t.status ?? '',
    type: t.type ?? '',
    priority: t.priority?.label ?? '',
    priorityLevel: t.priority?.level ?? '',
    assignee: t.assignee?.name ?? '',
    reporter: t.reporter?.name ?? '',
    project: t.project?.key ?? '',
    projectName: t.project?.name ?? '',
    labels: t.labels.join(', '),
    instance: t.instance,
    source: t.source,
    description: t.description ?? '',
    dueDate: t.dueDate ?? '',
    today: localDate(now),
  };
}

export const PLACEHOLDERS: { key: string; help: string }[] = [
  { key: 'key', help: 'Ticket key, such as ABC-123' },
  { key: 'title', help: 'Ticket title' },
  { key: 'url', help: 'Link to the ticket' },
  { key: 'status', help: 'Workflow status' },
  { key: 'type', help: 'Ticket type, such as Bug or Story' },
  { key: 'priority', help: 'Priority name as the tracker shows it' },
  { key: 'priorityLevel', help: 'Normalized priority: low, medium or high' },
  { key: 'assignee', help: 'Name of the assignee' },
  { key: 'reporter', help: 'Name of the reporter' },
  { key: 'project', help: 'Project key' },
  { key: 'projectName', help: 'Project name' },
  { key: 'labels', help: 'Labels, comma separated' },
  { key: 'instance', help: 'Tracker host the ticket came from' },
  { key: 'source', help: 'Kind of tracker the ticket came from' },
  { key: 'description', help: 'Ticket description' },
  { key: 'dueDate', help: 'Due date, YYYY-MM-DD' },
  { key: 'today', help: "Today's date, YYYY-MM-DD" },
];
