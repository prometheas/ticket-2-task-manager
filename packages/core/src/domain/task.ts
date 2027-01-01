import type { PriorityLevel } from './ticket';

/** The ticket a draft was built from. `fetchedAt` is the tracker state the task reflects. */
export interface TaskOrigin {
  source: string;
  instance: string;
  key: string;
  fetchedAt: string;
}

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
  origin?: TaskOrigin;
}
