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
