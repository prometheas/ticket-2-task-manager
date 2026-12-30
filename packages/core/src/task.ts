/** What we hand to a TaskSink. Neutral; sinks ignore what they cannot represent. */
export interface TaskDraft {
  title: string;
  note: string;
  /** ISO date (YYYY-MM-DD). */
  dueDate?: string;
  tags: string[];
  /** Project / list / area name in the task app, free text. */
  project?: string;
  flagged?: boolean;
  /** Canonical link back to the ticket. */
  url?: string;
}

export type SendResult =
  | { kind: 'open-url'; url: string; message: string }
  | { kind: 'created'; url?: string; message: string }
  | { kind: 'error'; message: string };
