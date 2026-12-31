import type { SinkAccount } from '../domain/account';
import type { TaskDraft } from '../domain/task';
import type { SinkCapabilities } from './capabilities';
import type { FieldSpec } from './fields';
import type { HostRule } from './hosts';
import type { Delivery, SendResult, VerifyResult } from './results';

export interface SinkContext {
  fetch: typeof fetch;
  credential(fieldKey: string): Promise<string | null>;
}

/** Runs in the background only. Sinks never open URLs; they return `open-url`. */
export interface TaskSink {
  id: string;
  name: string;
  settings: FieldSpec[];
  /** Origins an api sink fetches; for the manifest. None for url-scheme or mail. */
  hosts?: HostRule[];
  capabilities: SinkCapabilities;
  /** Per account, so one sink can offer several channels. */
  delivery(account: SinkAccount): Delivery;
  send(draft: TaskDraft, account: SinkAccount, ctx: SinkContext): Promise<SendResult>;
  verify?(account: SinkAccount, ctx: SinkContext): Promise<VerifyResult>;
}
