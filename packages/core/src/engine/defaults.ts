import type { SinkAccount, TrackerAccount } from '../domain/account';
import { DEFAULT_TEMPLATE } from '../template/types';

export interface ResolvedDefaults {
  sinkAccountId?: string;
  templateId: string;
  project?: string;
  tags: string[];
}

/** De-duplicates, keeping the first occurrence. */
export function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

export function resolveDefaults(
  tracker: TrackerAccount | null,
  sink: SinkAccount | null,
  fallbackTemplateId: string = DEFAULT_TEMPLATE.id,
): ResolvedDefaults {
  const sinkAccountId = tracker?.defaults.sinkAccountId;
  const project = tracker?.defaults.project ?? sink?.defaults.project;
  return {
    ...(sinkAccountId !== undefined && { sinkAccountId }),
    templateId: tracker?.defaults.templateId ?? sink?.defaults.templateId ?? fallbackTemplateId,
    ...(project !== undefined && { project }),
    tags: unique([...(tracker?.defaults.tags ?? []), ...(sink?.defaults.tags ?? [])]),
  };
}
