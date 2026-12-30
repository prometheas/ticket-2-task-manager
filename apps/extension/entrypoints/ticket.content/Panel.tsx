import {
  type PageState,
  type SendResult,
  type TaskDraft,
  type TrackerAccount,
} from '@t2tm/core';
import { useEffect, useState } from 'react';
import { DraftEditor } from '@/components/DraftEditor';
import { SinkPicker } from '@/components/SinkPicker';
import { TicketCard } from '@/components/TicketCard';
import { useStorage } from '@/hooks/useStorage';
import { sendToBackground } from '@/utils/messaging';
import { deliveryNotice, pickDefaultSink, safeBuildDraft, templateFor } from '@/utils/page-flow';
import { registry } from '@/utils/registry';
import { prefs, sinkAccounts, templates } from '@/utils/storage';

/** What the content script publishes to the panel. */
export interface PanelState extends Omit<PageState, 'trackerAccountId'> {
  trackerAccount: TrackerAccount | null;
  /** The tracker account was created on this visit. */
  discovered?: boolean;
  /** Why the background could not fill in the ticket or account. */
  error?: string;
}

export const NO_TICKET: PanelState = {
  detected: null,
  ticket: null,
  sourceId: null,
  trackerAccount: null,
};

export interface PanelApi {
  /** Calls the listener with the current state at once, then on every change. */
  subscribe(listener: (state: PanelState) => void): () => void;
  openSettings(): void;
}

interface Note {
  text: string;
  error?: boolean;
  action?: 'settings' | { url: string };
}

export function Panel({ api }: { api: PanelApi }) {
  const [state, setState] = useState(NO_TICKET);
  const [sinks] = useStorage(sinkAccounts);
  const [storedTemplates] = useStorage(templates);
  const [storedPrefs] = useStorage(prefs);
  const [open, setOpen] = useState(false);
  const [chosenSinkId, setChosenSinkId] = useState<string>();
  const [edit, setEdit] = useState<{ key: string; draft: TaskDraft }>();
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [dismissedFallback, setDismissedFallback] = useState<string>();

  useEffect(() => api.subscribe(setState), [api]);

  const { detected, ticket, trackerAccount, discovered, error } = state;
  // Nothing is sent with defaults before they have been read.
  const ready = !!(sinks && storedTemplates && storedPrefs);
  const sink =
    sinks?.find((s) => s.id === chosenSinkId) ??
    pickDefaultSink(sinks ?? [], trackerAccount, storedPrefs ?? {});
  const built = ticket
    ? safeBuildDraft(
        ticket,
        trackerAccount,
        sink,
        templateFor(storedTemplates ?? [], trackerAccount, sink),
      )
    : null;
  const base = built?.draft ?? null;
  const fallbackNotice = built?.fallbackNotice;
  // Edits last until the ticket, account, task app or template changes what would be built.
  const draftKey = JSON.stringify([sink?.id, base]);
  if (edit && edit.key !== draftKey) setEdit(undefined);
  const draft = edit?.key === draftKey ? edit.draft : base;

  // A notice about one ticket must not follow the user to the next.
  useEffect(() => setNote(null), [detected?.url]);

  useEffect(() => {
    if (error) setNote({ text: error, error: true });
    else if (discovered && trackerAccount) {
      setNote({ text: `New tracker account: ${trackerAccount.label}`, action: 'settings' });
    }
  }, [error, discovered, trackerAccount]);

  useEffect(() => {
    if (!note || note.error) return;
    const timer = setTimeout(() => setNote(null), 6000);
    return () => clearTimeout(timer);
  }, [note]);

  async function send() {
    if (!ticket || !draft) return;
    if (!sink) {
      setOpen(true);
      return;
    }
    setSending(true);
    setNote(null);
    try {
      const result: SendResult = await sendToBackground({
        type: 'task:send',
        ticket,
        draft,
        sinkAccountId: sink.id,
      });
      if (result.kind === 'error') {
        setNote({ text: result.message, error: true });
        return;
      }
      if (result.kind === 'open-url') {
        location.assign(result.url);
        const delivery = registry.sink(sink.sinkId).delivery(sink);
        setNote({ text: deliveryNotice(delivery, sink.label) });
      } else {
        setNote({
          text: deliveryNotice('api', sink.label),
          action: result.url ? { url: result.url } : undefined,
        });
      }
      setOpen(false);
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setSending(false);
    }
  }

  if (!detected) return null;
  const quick = ready && !!sink;

  return (
    <div className="t2t-root">
      {note && (
        <div className={`t2t-note ${note.error ? 'err' : ''}`} role="status">
          <span className="grow">{note.text}</span>
          {note.action === 'settings' && (
            <button className="btn btn-sm" onClick={api.openSettings}>
              Settings
            </button>
          )}
          {typeof note.action === 'object' && (
            <a href={note.action.url} target="_blank" rel="noreferrer">
              Open
            </a>
          )}
          <button className="btn btn-ghost btn-sm" title="Dismiss" onClick={() => setNote(null)}>
            ✕
          </button>
        </div>
      )}
      {/* Apart from `note`, so it neither times out nor replaces a send result or error. */}
      {fallbackNotice && fallbackNotice !== dismissedFallback && (
        <div className="t2t-note err" role="status">
          <span className="grow">{fallbackNotice}</span>
          <button className="btn btn-sm" onClick={api.openSettings}>
            Settings
          </button>
          <button
            className="btn btn-ghost btn-sm"
            title="Dismiss"
            onClick={() => setDismissedFallback(fallbackNotice)}
          >
            ✕
          </button>
        </div>
      )}
      {open && ticket && draft && (
        <div className="t2t-panel">
          <div className="t2t-panel-head">
            <h1>Send to task app</h1>
            <button className="btn btn-ghost btn-sm" title="Close" onClick={() => setOpen(false)}>
              ✕
            </button>
          </div>
          <TicketCard ticket={ticket} account={trackerAccount} />
          <SinkPicker
            accounts={sinks ?? []}
            value={sink?.id}
            onChange={setChosenSinkId}
            onManage={api.openSettings}
          />
          <DraftEditor
            key={draftKey}
            draft={draft}
            onChange={(next) => setEdit({ key: draftKey, draft: next })}
            caps={sink ? registry.sink(sink.sinkId).capabilities : undefined}
          />
          <div className="row-between">
            <button className="btn" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" disabled={sending || !quick} onClick={send}>
              {sending ? 'Sending…' : 'Send'}
            </button>
          </div>
        </div>
      )}
      {!ticket ? (
        <div className="t2t-mini">Reading {detected.key}…</div>
      ) : (
        !open && (
          <div className={`t2t-pill ${sending ? 'sending' : ''}`}>
            <button disabled={sending} onClick={quick ? send : () => setOpen(true)}>
              <span>{quick ? `Send to ${sink.label}` : 'Send to task app'}</span>
              <span className="t2t-key">{ticket.key}</span>
            </button>
            <button title="Review before sending" disabled={sending} onClick={() => setOpen(true)}>
              ▾
            </button>
          </div>
        )
      )}
    </div>
  );
}
