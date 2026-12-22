import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SendResult, SinkAccount, TaskDraft } from '@t2tm/core';
import { DraftEditor } from '@/components/DraftEditor';
import { SinkPicker } from '@/components/SinkPicker';
import { TicketCard } from '@/components/TicketCard';
import { useStorage } from '@/hooks/useStorage';
import { buildDraft, pickDefaultSink } from '@/utils/engine';
import { sendToBackground, type PageState } from '@/utils/messaging';
import { registry } from '@/utils/registry';
import { prefs, sinkAccounts } from '@/utils/storage';

export interface PanelApi {
  subscribe(l: (s: PageState) => void): () => void;
  refresh(): Promise<void>;
  openSettings(): void;
  tabId?: number;
}

interface Note { text: string; err?: boolean; action?: { label: string; onClick: () => void } }

export function Panel({ api, onControls }: { api: PanelApi; onControls: (c: { quickSend: () => void; toggle: () => void }) => void }) {
  const [state, setState] = useState<PageState>({ detected: null, ticket: null, trackerAccount: null, sourceId: null });
  const [open, setOpen] = useState(false);
  const [sinks] = useStorage(sinkAccounts);
  const [p] = useStorage(prefs);
  const [sinkId, setSinkId] = useState<string>();
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => api.subscribe(setState), [api]);

  const sink: SinkAccount | undefined = useMemo(() => sinks?.find((s) => s.id === sinkId) ?? undefined, [sinks, sinkId]);
  const caps = sink ? registry.sink(sink.sinkId).capabilities : undefined;

  // Choose default sink and rebuild draft when ticket / sink changes.
  useEffect(() => {
    if (!state.ticket) return;
    let alive = true;
    (async () => {
      const def = sink ?? (await pickDefaultSink(state.trackerAccount));
      if (!alive) return;
      if (def && def.id !== sinkId) setSinkId(def.id);
      setDraft(await buildDraft(state.ticket!, state.trackerAccount, def));
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.ticket, state.trackerAccount, sinkId]);

  useEffect(() => {
    if (state.discovered && state.trackerAccount) {
      const a = state.trackerAccount;
      setNote({ text: `New tracker account: ${a.label}${a.identity ? ` as ${a.identity.name}` : ''}.`, action: { label: 'Settings', onClick: api.openSettings } });
    }
  }, [state.discovered, state.trackerAccount, api]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 6000);
    return () => clearTimeout(t);
  }, [note]);

  const send = useCallback(async () => {
    if (!state.ticket || !draft) return;
    if (!sink) { setOpen(true); setNote({ text: 'Connect a task app first.', err: true, action: { label: 'Settings', onClick: api.openSettings } }); return; }
    setSending(true);
    const result: SendResult = await sendToBackground({ type: 'task:send', ticket: state.ticket, task: draft, sinkAccountId: sink.id });
    setSending(false);
    if (result.kind === 'error') setNote({ text: result.message, err: true });
    else { setNote({ text: result.message, action: result.kind === 'created' && result.url ? { label: 'Open', onClick: () => window.open(result.url, '_blank') } : undefined }); setOpen(false); }
  }, [state.ticket, draft, sink, api]);

  useEffect(() => {
    onControls({ quickSend: () => { void send(); }, toggle: () => setOpen((o) => !o) });
  }, [onControls, send]);

  if (!state.detected || hidden || p?.showPagePanel === false) return null;
  const ticket = state.ticket;
  const sinkName = sink ? `${registry.sink(sink.sinkId).glyph} ${sink.label}` : 'task app';
  const quick = p?.quickSend !== false && !!sink;

  return (
    <div className="t2t-root">
      {note && (
        <div className={`t2t-note ${note.err ? 'err' : ''}`}>
          <span className="grow">{note.text}</span>
          {note.action && <button className="btn btn-sm" onClick={note.action.onClick}>{note.action.label}</button>}
          <button className="btn btn-ghost btn-sm" onClick={() => setNote(null)}>✕</button>
        </div>
      )}
      {open && ticket && draft && (
        <div className="t2t-panel">
          <div className="t2t-panel-head">
            <h1>Send to task app</h1>
            <div className="row">
              <button className="btn btn-ghost btn-sm" title="Re-read ticket" onClick={() => api.refresh()}>↻</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>✕</button>
            </div>
          </div>
          <TicketCard ticket={ticket} account={state.trackerAccount} compact />
          <SinkPicker accounts={sinks ?? []} value={sinkId} onChange={setSinkId} onManage={api.openSettings} />
          <DraftEditor draft={draft} onChange={setDraft} caps={caps} />
          <div className="row-between">
            <button className="btn btn-ghost btn-sm btn-danger" onClick={() => setHidden(true)}>Hide on this page</button>
            <div className="row">
              <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={sending || !sink} onClick={send}>{sending ? 'Sending…' : 'Send'}</button>
            </div>
          </div>
        </div>
      )}
      {!open && (
        ticket ? (
          <div className={`t2t-pill ${sending ? 'sending' : ''}`}>
            <button onClick={quick ? send : () => setOpen(true)} title={quick ? 'Send with defaults (Alt+Shift+S)' : 'Review and send'}>
              <span>⇢</span>
              <span>{quick ? `Send to ${sinkName}` : 'Send to task app'}</span>
              <span className="t2t-key">{ticket.key}</span>
            </button>
            <button onClick={() => setOpen(true)} title="Review before sending">▾</button>
          </div>
        ) : (
          <div className="t2t-mini">Reading {state.detected.key}…</div>
        )
      )}
    </div>
  );
}
