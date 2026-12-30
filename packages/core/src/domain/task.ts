import type { PriorityLevel } from './ticket';

export interface TaskDraft {
  title: string;
  note: string;
  url: string;
  /** ISO date, `YYYY-MM-DD`. */
  dueDate?: string;
  tags: string[];
  project?: string;
  flagged: boolean;
  priority?: PriorityLevel;
}
