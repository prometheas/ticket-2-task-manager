import type { CredentialRef } from './credentials';
import type { Identity } from './identity';

export interface AccountDefaults {
  sinkAccountId?: string;
  templateId?: string;
  project?: string;
  tags?: string[];
}

export interface TrackerAccount {
  id: string;
  sourceId: string;
  instance: string;
  label: string;
  identity?: Identity;
  credentials: Record<string, CredentialRef>;
  settings: Record<string, string>;
  defaults: AccountDefaults;
  /** ISO 8601 timestamp. */
  discoveredAt: string;
  /** ISO 8601 timestamp. */
  lastSeenAt?: string;
}

export interface SinkAccount {
  id: string;
  sinkId: string;
  label: string;
  credentials: Record<string, CredentialRef>;
  settings: Record<string, string>;
  defaults: Omit<AccountDefaults, 'sinkAccountId'>;
  /** ISO 8601 timestamp. */
  createdAt: string;
}

export function trackerAccountKey(a: Pick<TrackerAccount, 'sourceId' | 'instance' | 'identity'>): string {
  return `${a.sourceId}|${a.instance}|${a.identity?.externalId ?? ''}`;
}
