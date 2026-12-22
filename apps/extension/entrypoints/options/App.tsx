import { useMemo, useState } from 'react';
import type { FieldSpec, SinkAccount, TaskTemplate, Ticket, TrackerAccount } from '@t2tm/core';
import { DEFAULT_TEMPLATE, PLACEHOLDERS, applyTemplate, newId } from '@t2tm/core';
import { browser } from '#imports';
import { Toast, type ToastState } from '@/components/Toast';
import { useStorage } from '@/hooks/useStorage';
import { sendToBackground } from '@/utils/messaging';
import { registry } from '@/utils/registry';
import { customInstances, history, prefs, sinkAccounts, templates, trackerAccounts } from '@/utils/storage';

const TABS = ['Accounts', 'Templates', 'History', 'About'] as const;
type Tab = (typeof TABS)[number];

const SAMPLE: Ticket = {
  sourceId: 'jira', instance: 'acme.atlassian.net', key: 'ACME-123', title: 'Checkout button unresponsive on Safari', url: 'https://acme.atlassian.net/browse/ACME-123',
  status: 'In Progress', type: 'Bug', priority: 'High', assignee: { name: 'Jane Doe' }, reporter: { name: 'Sam Lee' }, project: { key: 'ACME', name: 'Acme Store' },
  labels: ['frontend', 'safari'], dueDate: '2026-12-31', description: 'Steps to reproduce:\n1. Add item to cart\n2. Tap Checkout on iOS Safari\n\nNothing happens.', fidelity: 'api',
};

export function App() {
  const [tab, setTab] = useState<Tab>('Accounts');
  const [toast, setToast] = useState<ToastState | null>(null);
  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '28px 20px 60px' }} className="stack">
      <div className="row-between">
        <h1 className="row" style={{ fontSize: 20 }}><span>⇢</span> Ticket → Task</h1>
        <span className="badge badge-accent">prototype</span>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className="tab" onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === 'Accounts' && <Accounts notify={setToast} />}
      {tab === 'Templates' && <Templates />}
      {tab === 'History' && <History />}
      {tab === 'About' && <About />}
      <Toast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}

/* ---------------- Accounts ---------------- */

function Accounts({ notify }: { notify: (t: ToastState) => void }) {
  const [trackers, setTrackers] = useStorage(trackerAccounts);
  const [sinks, setSinks] = useStorage(sinkAccounts);
  const [tpls] = useStorage(templates);
  const [custom] = useStorage(customInstances);
  const [p, setPrefs] = useStorage(prefs);
  const [adding, setAdding] = useState<string | null>(null);
  const [newHost, setNewHost] = useState('');

  async function addJiraHost() {
    const host = newHost.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!host) return;
    const granted = await browser.permissions.request({ origins: [`https://${host}/*`] });
    if (!granted) { notify({ text: 'Permission declined.', kind: 'error' }); return; }
    const r = await sendToBackground({ type: 'instances:register', sourceId: 'jira', host });
    notify({ text: r.message, kind: r.ok ? 'ok' : 'error' });
    if (r.ok) setNewHost('');
  }

  const updateTracker = (id: string, patch: Partial<TrackerAccount>) => setTrackers((trackers ?? []).map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const updateSink = (id: string, patch: Partial<SinkAccount>) => setSinks((sinks ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)));

  return (
    <div className="stack" style={{ gap: 26 }}>
      <section className="stack">
        <div className="row-between">
          <div>
            <h2>Task apps</h2>
            <p className="small muted">Where tickets go. Add the same app twice for two accounts (e.g. work and personal Todoist).</p>
          </div>
        </div>
        {(sinks ?? []).length === 0 && <div className="card empty"><div className="big">📥</div>Nothing connected yet. Pick an app below.</div>}
        {(sinks ?? []).map((s) => (
          <SinkCard key={s.id} account={s} templates={tpls ?? []} onChange={(patch) => updateSink(s.id, patch)} onRemove={() => setSinks((sinks ?? []).filter((x) => x.id !== s.id))} notify={notify} />
        ))}
        <div className="row wrap">
          {Array.from(registry.sinks.values()).map((s) => <button key={s.id} className="btn" onClick={() => setAdding(s.id)}>{s.glyph} Add {s.name}</button>)}
        </div>
        {adding && (
          <AddSinkForm sinkId={adding} onCancel={() => setAdding(null)} onSave={async (acc) => { await setSinks([...(sinks ?? []), acc]); setAdding(null); notify({ text: `${acc.label} added.` }); }} />
        )}
      </section>

      <section className="stack">
        <div>
          <h2>Ticket trackers</h2>
          <p className="small muted">Accounts appear here automatically the first time you open a ticket while signed in. Each site is its own account, so multiple Jira sites or GitHub logins just work.</p>
        </div>
        {(trackers ?? []).length === 0 && <div className="card empty"><div className="big">🔎</div>No trackers seen yet. Open any Jira or GitHub issue, or <a href="http://localhost:4173/browse/DEMO-42" target="_blank" rel="noreferrer">the demo ticket</a>.</div>}
        {(trackers ?? []).map((t) => (
          <TrackerCard key={t.id} account={t} sinks={sinks ?? []} templates={tpls ?? []} onChange={(patch) => updateTracker(t.id, patch)} onRemove={() => setTrackers((trackers ?? []).filter((x) => x.id !== t.id))} />
        ))}
        <div className="card stack-sm">
          <strong>Self-hosted or custom-domain Jira</strong>
          <p className="small muted">Jira Cloud sites on atlassian.net are detected automatically. Add other hosts here; the browser will ask permission for that site.</p>
          <div className="row">
            <input className="input grow" placeholder="jira.example.com" value={newHost} onChange={(e) => setNewHost(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addJiraHost()} />
            <button className="btn btn-primary" onClick={addJiraHost}>Add site</button>
          </div>
          {(custom?.jira ?? []).length > 0 && <div className="row wrap small">{custom!.jira!.map((h) => <span key={h} className="badge">{h}</span>)}</div>}
        </div>
      </section>

      <section className="stack">
        <h2>Behaviour</h2>
        <div className="card stack-sm">
          <label className="check"><input type="checkbox" checked={p?.quickSend ?? true} onChange={(e) => setPrefs({ ...(p ?? { quickSend: true, showPagePanel: true }), quickSend: e.target.checked })} /> One-click send from the in-page button (use ▾ to review first)</label>
          <label className="check"><input type="checkbox" checked={p?.showPagePanel ?? true} onChange={(e) => setPrefs({ ...(p ?? { quickSend: true, showPagePanel: true }), showPagePanel: e.target.checked })} /> Show the floating button on ticket pages (toolbar popup always works)</label>
        </div>
      </section>
    </div>
  );
}

function Field({ spec, value, onChange }: { spec: FieldSpec; value: string; onChange: (v: string) => void }) {
  return (
    <div className="field">
      <label>{spec.label}{spec.required && ' *'}</label>
      {spec.kind === 'select' ? (
        <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
          {spec.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : (
        <input className="input" type={spec.kind === 'secret' ? 'password' : spec.kind === 'email' ? 'email' : 'text'} placeholder={spec.placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
      {spec.help && <span className="small muted">{spec.help}</span>}
    </div>
  );
}

function AddSinkForm({ sinkId, onCancel, onSave }: { sinkId: string; onCancel: () => void; onSave: (a: SinkAccount) => void }) {
  const sink = registry.sink(sinkId);
  const [label, setLabel] = useState(sink.name);
  const [settings, setSettings] = useState<Record<string, string>>(() => Object.fromEntries(sink.settingsFields.map((f) => [f.key, f.options?.[0]?.value ?? ''])));
  const missing = sink.settingsFields.filter((f) => f.required && !settings[f.key]);
  return (
    <div className="card stack" style={{ borderColor: 'var(--accent)' }}>
      <h2>{sink.glyph} New {sink.name} destination</h2>
      <div className="field"><label>Name</label><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Work OmniFocus" /></div>
      {sink.settingsFields.map((f) => <Field key={f.key} spec={f} value={settings[f.key] ?? ''} onChange={(v) => setSettings({ ...settings, [f.key]: v })} />)}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn btn-primary" disabled={missing.length > 0} onClick={() => onSave({ id: newId('snk'), sinkId, label: label || sink.name, settings, defaults: {}, createdAt: new Date().toISOString() })}>Save</button>
      </div>
    </div>
  );
}

function SinkCard({ account, templates: tpls, onChange, onRemove, notify }: { account: SinkAccount; templates: TaskTemplate[]; onChange: (p: Partial<SinkAccount>) => void; onRemove: () => void; notify: (t: ToastState) => void }) {
  const sink = registry.sink(account.sinkId);
  const [open, setOpen] = useState(false);
  async function verify() {
    const r = await sendToBackground({ type: 'sink:verify', sinkAccountId: account.id });
    notify({ text: r.message, kind: r.ok ? 'ok' : 'error' });
  }
  return (
    <div className="card stack-sm">
      <div className="row">
        <span className="glyph">{sink.glyph}</span>
        <div className="grow">
          <div className="row"><strong>{account.label}</strong><span className="badge">{sink.name}</span></div>
          <div className="small muted">{sink.deliveryHint(account)}</div>
        </div>
        {sink.verify && <button className="btn btn-sm" onClick={verify}>Test</button>}
        <button className="btn btn-sm btn-ghost" onClick={() => setOpen(!open)}>{open ? 'Done' : 'Edit'}</button>
      </div>
      {open && (
        <div className="stack-sm" style={{ paddingTop: 6 }}>
          <div className="field"><label>Name</label><input className="input" value={account.label} onChange={(e) => onChange({ label: e.target.value })} /></div>
          {sink.settingsFields.map((f) => <Field key={f.key} spec={f} value={account.settings[f.key] ?? ''} onChange={(v) => onChange({ settings: { ...account.settings, [f.key]: v } })} />)}
          <div className="field-inline">
            <div className="field"><label>Always add tags</label><input className="input" value={(account.defaults.tags ?? []).join(', ')} onChange={(e) => onChange({ defaults: { ...account.defaults, tags: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) } })} /></div>
            <div className="field"><label>Default project / list</label><input className="input" value={account.defaults.project ?? ''} onChange={(e) => onChange({ defaults: { ...account.defaults, project: e.target.value || undefined } })} /></div>
          </div>
          <div className="field"><label>Template</label>
            <select className="select" value={account.defaults.templateId ?? ''} onChange={(e) => onChange({ defaults: { ...account.defaults, templateId: e.target.value || undefined } })}>
              <option value="">(default)</option>{tpls.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-sm btn-danger" onClick={onRemove}>Remove</button></div>
        </div>
      )}
    </div>
  );
}

function TrackerCard({ account, sinks, templates: tpls, onChange, onRemove }: { account: TrackerAccount; sinks: SinkAccount[]; templates: TaskTemplate[]; onChange: (p: Partial<TrackerAccount>) => void; onRemove: () => void }) {
  const source = registry.source(account.sourceId);
  const [open, setOpen] = useState(false);
  return (
    <div className="card stack-sm">
      <div className="row">
        <span className="glyph">{source.glyph}</span>
        <div className="grow">
          <div className="row"><strong>{account.label}</strong><span className="badge mono">{account.instance}</span></div>
          <div className="small muted row">
            {account.identity?.avatarUrl && <img className="avatar" src={account.identity.avatarUrl} alt="" />}
            {account.identity ? <span>{account.identity.name}{account.identity.email ? ` · ${account.identity.email}` : ''}</span> : <span>Identity unknown (not signed in when last seen)</span>}
            {account.lastSeenAt && <span>· seen {new Date(account.lastSeenAt).toLocaleDateString()}</span>}
          </div>
        </div>
        <button className="btn btn-sm btn-ghost" onClick={() => setOpen(!open)}>{open ? 'Done' : 'Defaults'}</button>
      </div>
      {open && (
        <div className="stack-sm" style={{ paddingTop: 6 }}>
          <div className="field"><label>Name</label><input className="input" value={account.label} onChange={(e) => onChange({ label: e.target.value })} /></div>
          <div className="field"><label>Send tickets from here to</label>
            <select className="select" value={account.defaults.sinkAccountId ?? ''} onChange={(e) => onChange({ defaults: { ...account.defaults, sinkAccountId: e.target.value || undefined } })}>
              <option value="">(last used)</option>{sinks.map((s) => <option key={s.id} value={s.id}>{registry.sink(s.sinkId).glyph} {s.label}</option>)}
            </select>
          </div>
          <div className="field-inline">
            <div className="field"><label>Always add tags</label><input className="input" value={(account.defaults.tags ?? []).join(', ')} onChange={(e) => onChange({ defaults: { ...account.defaults, tags: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) } })} /></div>
            <div className="field"><label>Project / list</label><input className="input" value={account.defaults.project ?? ''} onChange={(e) => onChange({ defaults: { ...account.defaults, project: e.target.value || undefined } })} /></div>
          </div>
          <div className="field"><label>Template</label>
            <select className="select" value={account.defaults.templateId ?? ''} onChange={(e) => onChange({ defaults: { ...account.defaults, templateId: e.target.value || undefined } })}>
              <option value="">(default)</option>{tpls.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          {source.settingsFields.map((f) => <Field key={f.key} spec={f} value={account.settings[f.key] ?? ''} onChange={(v) => onChange({ settings: { ...account.settings, [f.key]: v } })} />)}
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-sm btn-danger" onClick={onRemove}>Forget</button></div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Templates ---------------- */

function Templates() {
  const [tpls, setTpls] = useStorage(templates);
  const [selId, setSelId] = useState<string>('default');
  const list = tpls ?? [DEFAULT_TEMPLATE];
  const sel = list.find((t) => t.id === selId) ?? list[0]!;
  const update = (patch: Partial<TaskTemplate>) => setTpls(list.map((t) => (t.id === sel.id ? { ...t, ...patch } : t)));
  const preview = useMemo(() => applyTemplate(SAMPLE, sel), [sel]);
  return (
    <div className="stack">
      <p className="small muted">Templates shape the task. Pick one per tracker account or per task app in Accounts. Placeholders look like <span className="mono">{'{{key}}'}</span>.</p>
      <div className="row">
        <select className="select" style={{ maxWidth: 260 }} value={sel.id} onChange={(e) => setSelId(e.target.value)}>{list.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <button className="btn btn-sm" onClick={() => { const t = { ...sel, id: newId('tpl'), name: `${sel.name} copy` }; setTpls([...list, t]); setSelId(t.id); }}>Duplicate</button>
        {sel.id !== 'default' && <button className="btn btn-sm btn-danger" onClick={() => { setTpls(list.filter((t) => t.id !== sel.id)); setSelId('default'); }}>Delete</button>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div className="stack-sm">
          <div className="field"><label>Name</label><input className="input" value={sel.name} onChange={(e) => update({ name: e.target.value })} /></div>
          <div className="field"><label>Task title</label><input className="input mono" value={sel.title} onChange={(e) => update({ title: e.target.value })} /></div>
          <div className="field"><label>Note</label><textarea className="textarea mono" rows={8} value={sel.note} onChange={(e) => update({ note: e.target.value })} /></div>
          <div className="field"><label>Tags</label><input className="input mono" value={sel.tags.join(', ')} onChange={(e) => update({ tags: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} /></div>
          <label className="check"><input type="checkbox" checked={sel.carryDueDate} onChange={(e) => update({ carryDueDate: e.target.checked })} /> Carry the ticket’s due date over</label>
        </div>
        <div className="stack-sm">
          <h3>Preview with a sample ticket</h3>
          <div className="card stack-sm">
            <strong>{preview.title}</strong>
            <pre className="preview">{preview.note}</pre>
            <div className="row wrap small">{preview.tags.map((t) => <span key={t} className="badge">{t}</span>)}{preview.dueDate && <span className="badge">due {preview.dueDate}</span>}</div>
          </div>
          <h3>Placeholders</h3>
          <table className="table small">
            <tbody>{PLACEHOLDERS.map((p) => <tr key={p.key}><td className="mono">{`{{${p.key}}}`}</td><td className="muted">{p.help}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------------- History ---------------- */

function History() {
  const [hist, setHist] = useStorage(history);
  if (!hist || hist.length === 0) return <div className="card empty"><div className="big">🕰️</div>Nothing sent yet.</div>;
  return (
    <div className="stack">
      <div className="row-between"><p className="small muted">Last {hist.length} sends. Stored locally only.</p><button className="btn btn-sm" onClick={() => setHist([])}>Clear</button></div>
      <table className="table small">
        <thead><tr><th>When</th><th>Task</th><th>To</th><th>Result</th></tr></thead>
        <tbody>
          {hist.map((h) => (
            <tr key={h.id}>
              <td className="muted" style={{ whiteSpace: 'nowrap' }}>{new Date(h.at).toLocaleString()}</td>
              <td><a href={h.ticketUrl} target="_blank" rel="noreferrer">{h.ticketKey}</a> {h.title}</td>
              <td>{h.sinkLabel}</td>
              <td><span className={`badge ${h.result === 'error' ? 'badge-danger' : 'badge-ok'}`}>{h.result}</span> <span className="muted">{h.message}</span>{h.resultUrl && <> <a href={h.resultUrl} target="_blank" rel="noreferrer">open</a></>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- About ---------------- */

function About() {
  const m = browser.runtime.getManifest();
  return (
    <div className="stack">
      <div className="card stack-sm">
        <strong>{m.name} v{m.version}</strong>
        <p className="small muted">Throwaway UX prototype. Successor to jira-2-omnifocus. Everything is stored locally in the browser; nothing leaves your machine except the calls to the tracker you are already signed into and to the task app you configured.</p>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div className="card stack-sm">
          <h3>Trackers</h3>
          {Array.from(registry.sources.values()).map((s) => (
            <div key={s.id} className="row"><span className="glyph">{s.glyph}</span><div><strong>{s.name}</strong><div className="small muted">{[s.capabilities.api && 'API', s.capabilities.dom && 'page scrape', s.capabilities.identity && 'who-am-I'].filter(Boolean).join(' · ')}</div></div></div>
          ))}
        </div>
        <div className="card stack-sm">
          <h3>Task apps</h3>
          {Array.from(registry.sinks.values()).map((s) => (
            <div key={s.id} className="row"><span className="glyph">{s.glyph}</span><div><strong>{s.name}</strong><div className="small muted">{Object.entries(s.capabilities).filter(([, v]) => v).map(([k]) => k).join(' · ')}</div></div></div>
          ))}
        </div>
      </div>
      <div className="card stack-sm">
        <h3>Shortcuts</h3>
        <p className="small"><span className="kbd">⌥⇧S</span> send the ticket on this page with defaults. Change it in your browser’s extension shortcuts page.</p>
      </div>
    </div>
  );
}
