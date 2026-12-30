import type { TrackerAccount } from '../domain/account';
import type { Identity } from '../domain/identity';
import type { Ticket } from '../domain/ticket';
import type { SourceCapabilities } from './capabilities';
import type { FieldSpec } from './fields';
import type { HostRule } from './hosts';

export interface Detected {
  instance: string;
  key: string;
  url: string;
}

/** Runs in a content script: pure, synchronous, DOM only. It gets no context. */
export interface SourcePage {
  detect(url: string, instances: readonly string[]): Detected | null;
  readPage(detected: Detected, doc: Document): Partial<Ticket>;
}

export interface ConnectorContext {
  fetch: typeof fetch;
  account?: TrackerAccount;
  credential(fieldKey: string): Promise<string | null>;
}

/** Runs in the background, with network and credential access. */
export interface SourceConnector {
  fetchTicket(detected: Detected, ctx: ConnectorContext): Promise<Partial<Ticket>>;
  identify?(instance: string, ctx: ConnectorContext): Promise<Identity | null>;
}

export interface TicketSource {
  id: string;
  name: string;
  /** Used for manifest matches and detection. */
  hosts: HostRule[];
  /** Per-account settings, e.g. a GitHub token. */
  settings: FieldSpec[];
  capabilities: SourceCapabilities;
  page: SourcePage;
  connector: SourceConnector;
}
