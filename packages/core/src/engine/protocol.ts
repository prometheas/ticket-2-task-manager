import type { SendResult, VerifyResult } from '../contracts/results';
import type { Detected } from '../contracts/source';
import type { SinkAccount, TrackerAccount } from '../domain/account';
import type { TaskDraft } from '../domain/task';
import type { Ticket } from '../domain/ticket';

export interface PageState {
  detected: Detected | null;
  ticket: Ticket | null;
  trackerAccountId: string | null;
  sourceId: string | null;
}

export type Msg =
  | { type: 'page:state' }
  | { type: 'page:detected'; detected: Detected; sourceId: string; page: Partial<Ticket> }
  | { type: 'ticket:resolve'; sourceId: string; detected: Detected; page: Partial<Ticket> }
  | { type: 'task:send'; ticket: Ticket; draft: TaskDraft; sinkAccountId: string }
  | { type: 'settings:open' }
  | { type: 'account:ensure'; sourceId: string; instance: string }
  | {
      type: 'account:secret';
      kind: 'tracker' | 'sink';
      accountId: string;
      fieldKey: string;
      value: string | null;
    }
  | { type: 'account:remove'; kind: 'tracker' | 'sink'; accountId: string }
  | { type: 'account:upsert'; kind: 'tracker'; account: TrackerAccount }
  | { type: 'account:upsert'; kind: 'sink'; account: SinkAccount }
  | { type: 'sink:verify'; sinkAccountId: string };

// Distributes over a union `type`, giving a union of replies.
type ReplyFor<T extends Msg['type']> = T extends 'page:state'
  ? PageState
  : T extends 'ticket:resolve'
    ? Ticket
    : T extends 'task:send'
      ? SendResult
      : T extends 'account:ensure'
        ? { account: TrackerAccount; discovered: boolean }
        : T extends 'sink:verify'
          ? VerifyResult
          : { ok: true };

/** Reply for a message, chosen by its `type` alone. */
export type Reply<M extends { type: Msg['type'] }> = ReplyFor<M['type']>;

export type Handlers = {
  [T in Msg['type']]?: (msg: Extract<Msg, { type: T }>) => Promise<Reply<Extract<Msg, { type: T }>>>;
};

export class UnhandledMessageError extends Error {
  readonly type: string;

  constructor(type: string) {
    super(`No handler for message type "${type}"`);
    this.name = 'UnhandledMessageError';
    this.type = type;
  }
}

export function defineHandler(handlers: Handlers): (msg: Msg) => Promise<unknown> {
  return async (msg) => {
    // TS cannot correlate the looked-up key with the handler's parameter type.
    // hasOwn keeps a malformed type such as 'toString' from reaching Object.prototype.
    const handler = (Object.hasOwn(handlers, msg.type) ? handlers[msg.type] : undefined) as
      | ((m: Msg) => Promise<unknown>)
      | undefined;
    if (!handler) throw new UnhandledMessageError(msg.type);
    return handler(msg);
  };
}
