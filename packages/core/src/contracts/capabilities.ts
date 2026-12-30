import type { SinkContext } from './sink';

export interface SourceCapabilities {
  api: boolean;
  dom: boolean;
  identity: boolean;
  dueDate: boolean;
  priority: boolean;
  description: boolean;
}

export interface Option {
  value: string;
  label: string;
}

/** What a sink can accept. The engine strips or folds draft fields to fit. */
export interface SinkCapabilities {
  note: { maxLength?: number } | false;
  url: 'field' | 'in-note' | false;
  dueDate: { time: boolean } | false;
  tags: { shape: 'list' | 'single'; separator?: string } | false;
  project: { shape: 'free-text' | 'pick'; options?(ctx: SinkContext): Promise<Option[]> } | false;
  flag: boolean;
  priority: { levels: 3 | 4 } | false;
}
