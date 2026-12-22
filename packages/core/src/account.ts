export interface Identity {
  name: string;
  email?: string;
  avatarUrl?: string;
}

/** One login on one instance of one tracker. Many per tracker allowed. */
export interface TrackerAccount {
  id: string;
  sourceId: string;
  /** Host, e.g. "acme.atlassian.net". */
  instance: string;
  label: string;
  identity?: Identity;
  /** Provider-specific settings, e.g. { token } for GitHub. */
  settings: Record<string, string>;
  /** Overrides for this account. */
  defaults: AccountDefaults;
  discoveredAt: string;
  lastSeenAt?: string;
}

export interface AccountDefaults {
  /** Preferred sink account id for tickets from this tracker account. */
  sinkAccountId?: string;
  templateId?: string;
  project?: string;
  tags?: string[];
}

/** One configured destination, e.g. "OmniFocus (Mail Drop)" or "Todoist personal". */
export interface SinkAccount {
  id: string;
  sinkId: string;
  label: string;
  settings: Record<string, string>;
  defaults: Omit<AccountDefaults, 'sinkAccountId'>;
  createdAt: string;
}
