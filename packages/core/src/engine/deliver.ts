import type { SinkCapabilities } from '../contracts/capabilities';
import type { Delivery, SendResult } from '../contracts/results';
import type { SinkContext, TaskSink } from '../contracts/sink';
import type { SinkAccount } from '../domain/account';
import type { TaskDraft } from '../domain/task';

/** Puts the url under the note. The note gives up room first; `maxLength` caps the whole. */
function appendUrl(note: string, url: string, maxLength = Infinity): string {
  const room = Math.max(0, maxLength - url.length - 2);
  const kept = note.slice(0, room);
  return (kept ? `${kept}\n\n${url}` : url).slice(0, maxLength);
}

/** Strips or folds draft fields to fit what a sink declared. Returns a new draft. */
export function shapeDraft(draft: TaskDraft, caps: SinkCapabilities): TaskDraft {
  const shaped: TaskDraft = { ...draft, tags: [...draft.tags] };

  const maxLength = caps.note ? caps.note.maxLength : undefined;
  if (caps.note === false) {
    shaped.note = '';
  } else if (maxLength !== undefined) {
    shaped.note = shaped.note.slice(0, maxLength);
  }

  if (caps.url === 'in-note' && shaped.url && !shaped.note.includes(shaped.url)) {
    shaped.note = appendUrl(shaped.note, shaped.url, maxLength);
  }
  if (caps.url !== 'field') shaped.url = '';

  if (caps.dueDate === false) delete shaped.dueDate;

  if (caps.tags === false) {
    shaped.tags = [];
  } else if (caps.tags.shape === 'single' && shaped.tags.length > 0) {
    shaped.tags = [shaped.tags.join(caps.tags.separator ?? ', ')];
  }

  if (caps.project === false) delete shaped.project;
  if (!caps.flag) shaped.flagged = false;
  if (caps.priority === false) delete shaped.priority;

  return shaped;
}

function allows(delivery: Delivery, kind: SendResult['kind']): boolean {
  if (kind === 'created') return delivery === 'api';
  if (kind === 'open-url') return delivery === 'url-scheme' || delivery === 'mail';
  return true;
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** The only sanctioned path to `sink.send`: hosts call this, never `send`. */
export async function deliver(
  sink: TaskSink,
  draft: TaskDraft,
  account: SinkAccount,
  ctx: SinkContext,
): Promise<SendResult> {
  const shaped = shapeDraft(draft, sink.capabilities);

  // Asked before send, so that a failure here can never follow a task already created.
  let delivery: Delivery;
  try {
    delivery = sink.delivery(account);
  } catch (e) {
    return {
      kind: 'error',
      message: `contract violation: ${sink.id} delivery() threw: ${errorMessage(e)}`,
      retryable: false,
    };
  }

  let result: SendResult;
  try {
    result = await sink.send(shaped, account, ctx);
  } catch (e) {
    return { kind: 'error', message: errorMessage(e), retryable: true };
  }

  if (typeof (result as Partial<SendResult> | null | undefined)?.kind !== 'string') {
    return {
      kind: 'error',
      message: `contract violation: ${sink.id} send() returned no result`,
      retryable: false,
    };
  }
  if (!allows(delivery, result.kind)) {
    return {
      kind: 'error',
      message: `contract violation: ${sink.id} returned ${result.kind} for ${delivery} delivery`,
      retryable: false,
    };
  }
  return result;
}
