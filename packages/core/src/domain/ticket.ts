import type { Identity } from './identity';

export type PriorityLevel = 'low' | 'medium' | 'high';

export type Fidelity = 'url' | 'dom' | 'api';

export interface Ticket {
  source: string;
  instance: string;
  key: string;
  title: string;
  url: string;
  status?: string;
  type?: string;
  priority?: { label: string; level?: PriorityLevel };
  assignee?: Identity;
  reporter?: Identity;
  project?: { key: string; name: string };
  labels: string[];
  description?: string;
  /** ISO date, `YYYY-MM-DD`. */
  dueDate?: string;
  fidelity: Fidelity;
  /** ISO 8601 timestamp. */
  fetchedAt: string;
}

/** Every `Ticket` field. Layer merging copies these and nothing else. */
export const TICKET_KEYS = [
  'source',
  'instance',
  'key',
  'title',
  'url',
  'status',
  'type',
  'priority',
  'assignee',
  'reporter',
  'project',
  'labels',
  'description',
  'dueDate',
  'fidelity',
  'fetchedAt',
] as const satisfies readonly (keyof Ticket)[];

// Fails typecheck when a `Ticket` field is missing from `TICKET_KEYS`.
const _exhaustive: Record<Exclude<keyof Ticket, (typeof TICKET_KEYS)[number]>, never> = {};
