import { useEffect, useMemo, useState } from 'react';
import type { SendResult, SinkAccount, TaskDraft } from '@t2tm/core';
import { browser } from '#imports';
import { DraftEditor } from '@/components/DraftEditor';
import { SinkPicker } from '@/components/SinkPicker';
import { TicketCard } from '@/components/TicketCard';
import { Toast, type ToastState } from '@/components/Toast';
import { useStorage } from '@/hooks/useStorage';
import { buildDraft, pickDefaultSink } from '@/utils/engine';
import { sendToBackground, sendToTab, type PageState } from '@/utils/messaging';
import { registry } from '@/utils/registry';
import { history, sinkAccounts } from '@/utils/storage';

const DEMO_URL = 'http://localhost:4173/browse/DEMO-42';

export function App() {
  const [tabId, setTabId] = useState<number>();
  const [tabUrl, setTabUrl] = useState<string>();
  const [page, setPage] = useState<PageState | null | 'none'>(null);
  const [sinks] = useStorage(sinkAccounts);
  const [hist] = useStorage(history);
  const [sinkId, setSinkId] = useState<string>();
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const sink: SinkAccount | undefined = useMemo(() => sinks?.find((s) => s.id === sinkId), [sinks, sinkId]);
  const openSettings = () => browser.runtime.openOptionsPage();

  useEffect(() => {
    (async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      setTabId(tab?.id); setTabUrl(tab?.url);
      if (!tab?.id) { setPage('none'); return; }
      try {
        const s = await sendToTab(tab.id, { type: 'page:state' });
        setPage(s.detected ? s : 'none');
        if (s.detected && !s.ticket) setTimeout(async () => setPage(await sendToTab(tab.id!, { type: 'page:state' })), 1200);
      } catch { setPage('none'); }
    })();
  }, []);

  useEffect(() => {
    if (!page || page === 'none' || !page.ticket) return;
    let alive = true;
    (async () => {
      const def = sink ?? (await pickDefaultSink(page.trackerAccount));
      if (!alive) return;
      if (def && def.id !== sinkId) setSinkId(def.id);
      setDraft(await buildDraft(page.ticket!, page.trackerAccount, def));
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, sinkId]);

  async function send() {
    if (!page || page === 'none' || !page.ticket || !draft || !sink) return;
    setSending(true);
    const r: SendResult = await sendToBackground({ type: 'task:send', ticket: page.ticket, task: draft, sinkAccountId: sink.id, tabId });
    setSending(false);
    setToast(r.kind === 'error' ? { text: r.message, kind: 'error' } : { text: r.message, href: r.kind === 'created' ? r.url : undefined });
  }

  return (
    <div style={{ padding: 14 }} className="stack">
      <div className="row-between">
        <h1 className="row"><span>⇢</span> Ticket → Task</h1>
        <button className="btn btn-ghost btn-sm" onClick={openSettings} title="Settings">⚙︎</button>
      </div>

      {page === null && <p className="muted small">Looking at this tab…</p>}

      {page === 'none' && (
        <div className="empty card">
          <div className="big">🫥</div>
          <p><strong>No ticket on this page.</strong></p>
          <p className="small" style={{ marginTop: 6 }}>Open a ticket on one of these and I’ll light up:</p>
          <div className="row wrap small" style={{ justifyContent: 'center', marginTop: 8 }}>
            {Array.from(registry.sources.values()).map((s) => <span key={s.id} className="badge">{s.glyph} {s.name}</span>)}
          </div>
          <div className="row" style={{ justifyContent: 'center', marginTop: 12, gap: 6 }}>
            <button className="btn btn-sm" onClick={() => browser.tabs.create({ url: DEMO_URL })}>Try the demo ticket</button>
            <button className="btn btn-sm" onClick={openSettings}>Add a Jira site</button>
          </div>
          {tabUrl && <p className="small muted mono ellipsis" style={{ marginTop: 10 }}>{tabUrl}</p>}
        </div>
      )}

      {page && page !== 'none' && !page.ticket && <div className="card">Reading {page.detected?.key}…</div>}

      {page && page !== 'none' && page.ticket && draft && (
        <>
          <TicketCard ticket={page.ticket} account={page.trackerAccount} />
          <SinkPicker accounts={sinks ?? []} value={sinkId} onChange={setSinkId} onManage={openSettings} />
          <DraftEditor draft={draft} onChange={setDraft} caps={sink ? registry.sink(sink.sinkId).capabilities : undefined} />
          <div className="row-between">
            <span className="small muted">Shortcut <span className="kbd">⌥⇧S</span> sends with defaults</span>
            <button className="btn btn-primary" disabled={!sink || sending} onClick={send}>{sending ? 'Sending…' : `Send${sink ? ` to ${registry.sink(sink.sinkId).name}` : ''}`}</button>
          </div>
        </>
      )}

      {hist && hist.length > 0 && (
        <>
          <div className="divider" />
          <h3>Recent</h3>
          <div className="list">
            {hist.slice(0, 4).map((h) => (
              <div key={h.id} className="list-item small">
                <span className={`badge ${h.result === 'error' ? 'badge-danger' : 'badge-ok'}`}>{h.result === 'error' ? 'failed' : 'sent'}</span>
                <a className="grow ellipsis" href={h.ticketUrl} target="_blank" rel="noreferrer" title={h.title}>{h.title}</a>
                <span className="muted ellipsis" style={{ maxWidth: 110 }}>{h.sinkLabel}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <Toast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}
