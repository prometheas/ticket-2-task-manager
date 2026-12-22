import type { Identity, SinkAccount, TrackerAccount } from './account';
import type { SendResult, TaskDraft } from './task';
import type { Ticket } from './ticket';

export interface FieldSpec {
  key: string;
  label: string;
  kind: 'text' | 'secret' | 'email' | 'select';
  placeholder?: string;
  help?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
}

export interface DetectedTicket {
  instance: string;
  key: string;
  url: string;
}

export interface SourceContext {
  url: string;
  /** Present only in content scripts. */
  document?: Document;
  fetch: typeof fetch;
  account?: TrackerAccount;
}

export interface SourceCapabilities {
  api: boolean;
  dom: boolean;
  identity: boolean;
}

/** A ticket tracker. */
export interface TicketSource {
  id: string;
  name: string;
  /** Emoji or short glyph for the prototype UI. */
  glyph: string;
  /** Match patterns for the manifest. */
  matches: string[];
  /** Extra per-instance settings (e.g. API token for private GitHub repos). */
  settingsFields: FieldSpec[];
  capabilities: SourceCapabilities;
  /** Decide whether this URL is a ticket page, with the known custom instances. */
  detect(url: string, knownInstances: string[]): DetectedTicket | null;
  /** Pull the full ticket. Should degrade gracefully (api -> dom -> url). */
  extract(detected: DetectedTicket, ctx: SourceContext): Promise<Ticket>;
  /** Who am I on this instance? Used for account auto-discovery. */
  identify?(instance: string, ctx: SourceContext): Promise<Identity | null>;
}

export interface SinkCapabilities {
  note: boolean;
  dueDate: boolean;
  tags: boolean;
  project: boolean;
  flag: boolean;
}

export interface SinkContext {
  fetch: typeof fetch;
}

/** A personal task app. */
export interface TaskSink {
  id: string;
  name: string;
  glyph: string;
  /** What the user must enter when adding an account of this sink. */
  settingsFields: FieldSpec[];
  capabilities: SinkCapabilities;
  /** Short line explaining how delivery works, shown in the UI. */
  deliveryHint(account: SinkAccount): string;
  send(task: TaskDraft, account: SinkAccount, ctx: SinkContext): Promise<SendResult>;
  /** Optional connection check for token-based sinks. */
  verify?(account: SinkAccount, ctx: SinkContext): Promise<{ ok: boolean; message: string }>;
}
