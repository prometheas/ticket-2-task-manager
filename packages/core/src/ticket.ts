/** Provider-neutral representation of a ticket pulled from any tracker. */
export interface TicketPerson {
  name: string;
  email?: string;
  avatarUrl?: string;
}

export interface Ticket {
  /** Which TicketSource produced this. */
  sourceId: string;
  /** Instance the ticket lives on, e.g. "acme.atlassian.net" or "github.com". */
  instance: string;
  /** Human key, e.g. "ACME-123" or "owner/repo#42". */
  key: string;
  title: string;
  url: string;
  status?: string;
  type?: string;
  priority?: string;
  assignee?: TicketPerson;
  reporter?: TicketPerson;
  project?: { key: string; name?: string };
  labels: string[];
  /** ISO date (YYYY-MM-DD). */
  dueDate?: string;
  /** Plain-text description, already flattened. */
  description?: string;
  /** Where the data came from; useful in the UI to show fidelity. */
  fidelity: 'api' | 'dom' | 'url';
}
