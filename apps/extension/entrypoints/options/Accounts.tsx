import type { AccountDefaults, SinkAccount, TaskTemplate, TrackerAccount } from '@t2tm/core';
import { useId, useState } from 'react';
import { parseTags } from '@/components/DraftEditor';
import { Field } from '@/components/Field';
import type { ToastState } from '@/components/Toast';
import { useStorage } from '@/hooks/useStorage';
import { initialSettings, missingRequired, newSinkAccount } from '@/utils/account-form';
import { sendToBackground } from '@/utils/messaging';
import { registry } from '@/utils/registry';
import { sinkAccounts, templates, trackerAccounts } from '@/utils/storage';

const DELIVERY = { api: 'API', 'url-scheme': 'URL scheme', mail: 'Mail' } as const;
const END = { justifyContent: 'flex-end' } as const;

type Notify = (toast: ToastState) => void;

export function Accounts({ notify }: { notify: Notify }) {
  const [trackers, setTrackers] = useStorage(trackerAccounts);
  const [sinks, setSinks] = useStorage(sinkAccounts);
  const [tpls] = useStorage(templates);
  const [adding, setAdding] = useState<string | null>(null);
  // The inputs take their first value only, so wait for storage.
  if (!trackers || !sinks || !tpls) return null;

  return (
    <div className="stack" style={{ gap: 26 }}>
      <section className="stack">
        <div>
          <h2>Task apps</h2>
          <p className="small muted">
            Where tickets go. Add the same app twice for two accounts (e.g. work and personal).
          </p>
        </div>
        {sinks.length === 0 && (
          <div className="card empty">Nothing connected yet. Pick an app below.</div>
        )}
        {sinks.map((account) => (
          <SinkCard
            key={account.id}
            account={account}
            templates={tpls}
            notify={notify}
            onChange={(next) => setSinks(sinks.map((s) => (s.id === next.id ? next : s)))}
            onRemove={() => setSinks(sinks.filter((s) => s.id !== account.id))}
          />
        ))}
        <div className="row wrap">
          {registry.sinks().map((sink) => (
            <button key={sink.id} className="btn" onClick={() => setAdding(sink.id)}>
              Add {sink.name}
            </button>
          ))}
        </div>
        {adding && (
          <AddSinkForm
            key={adding}
            sinkId={adding}
            onCancel={() => setAdding(null)}
            onSave={async (account) => {
              await setSinks([...sinks, account]);
              setAdding(null);
              notify({ text: `${account.label} added.` });
            }}
          />
        )}
      </section>

      <section className="stack">
        <div>
          <h2>Ticket trackers</h2>
          <p className="small muted">
            Accounts appear here automatically the first time you open a ticket while signed in.
            Each site is its own account.
          </p>
        </div>
        {trackers.length === 0 && (
          <div className="card empty">
            No trackers seen yet. Open a ticket in your tracker while signed in.
          </div>
        )}
        {trackers.map((account) => (
          <TrackerCard
            key={account.id}
            account={account}
            sinks={sinks}
            templates={tpls}
            onChange={(next) => setTrackers(trackers.map((t) => (t.id === next.id ? next : t)))}
            onRemove={() => setTrackers(trackers.filter((t) => t.id !== account.id))}
          />
        ))}
      </section>
    </div>
  );
}

function NameField({ value, onChange }: { value: string; onChange(value: string): void }) {
  return (
    <Field
      spec={{ key: 'label', label: 'Name', kind: 'text' }}
      value={value}
      onChange={onChange}
    />
  );
}

interface AddProps {
  sinkId: string;
  onCancel(): void;
  onSave(account: SinkAccount): void;
}

function AddSinkForm({ sinkId, onCancel, onSave }: AddProps) {
  const sink = registry.sink(sinkId);
  const fields = sink.settings.filter((f) => f.kind !== 'secret');
  const [label, setLabel] = useState(sink.name);
  const [settings, setSettings] = useState(() => initialSettings(fields));
  return (
    <div className="card stack" style={{ borderColor: 'var(--accent)' }}>
      <h2>New {sink.name} destination</h2>
      <NameField value={label} onChange={setLabel} />
      {fields.map((f) => (
        <Field
          key={f.key}
          spec={f}
          value={settings[f.key] ?? ''}
          onChange={(value) => setSettings({ ...settings, [f.key]: value })}
        />
      ))}
      <div className="row" style={END}>
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button
          className="btn btn-primary"
          disabled={missingRequired(fields, settings).length > 0}
          onClick={() => onSave(newSinkAccount(sink, label, settings, new Date()))}
        >
          Save
        </button>
      </div>
    </div>
  );
}

interface SinkCardProps {
  account: SinkAccount;
  templates: TaskTemplate[];
  notify: Notify;
  onChange(account: SinkAccount): void;
  onRemove(): void;
}

function SinkCard({ account, templates: tpls, notify, onChange, onRemove }: SinkCardProps) {
  const sink = registry.sink(account.sinkId);
  const [open, setOpen] = useState(false);

  async function test() {
    try {
      const { ok, message } = await sendToBackground({
        type: 'sink:verify',
        sinkAccountId: account.id,
      });
      notify({ text: message, kind: ok ? 'ok' : 'error' });
    } catch (e) {
      notify({ text: e instanceof Error ? e.message : String(e), kind: 'error' });
    }
  }

  return (
    <div className="card stack-sm">
      <div className="row">
        <div className="grow">
          <div className="row">
            <strong>{account.label}</strong>
            <span className="badge">{sink.name}</span>
          </div>
          <div className="small muted">{DELIVERY[sink.delivery(account)]}</div>
        </div>
        {sink.verify && (
          <button className="btn btn-sm" onClick={test}>
            Test
          </button>
        )}
        <button className="btn btn-sm btn-ghost" onClick={() => setOpen(!open)}>
          {open ? 'Done' : 'Edit'}
        </button>
      </div>
      {open && (
        <div className="stack-sm">
          <NameField value={account.label} onChange={(label) => onChange({ ...account, label })} />
          {sink.settings.map((f) => (
            <Field
              key={f.key}
              spec={f}
              value={account.settings[f.key] ?? ''}
              onChange={(value) =>
                onChange({ ...account, settings: { ...account.settings, [f.key]: value } })
              }
            />
          ))}
          <DefaultsFields
            defaults={account.defaults}
            templates={tpls}
            onChange={(defaults) => onChange({ ...account, defaults })}
          />
          <div className="row" style={END}>
            <button className="btn btn-sm btn-danger" onClick={onRemove}>
              Remove
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface TrackerCardProps {
  account: TrackerAccount;
  sinks: SinkAccount[];
  templates: TaskTemplate[];
  onChange(account: TrackerAccount): void;
  onRemove(): void;
}

function TrackerCard({ account, sinks, templates: tpls, onChange, onRemove }: TrackerCardProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { identity, defaults } = account;
  return (
    <div className="card stack-sm">
      <div className="row">
        <div className="grow">
          <div className="row">
            <strong>{account.label}</strong>
            <span className="badge mono">{account.instance}</span>
          </div>
          <div className="small muted">
            {identity
              ? [identity.name, identity.email].filter(Boolean).join(' · ')
              : 'Identity unknown (not signed in when last seen)'}
          </div>
        </div>
        <button className="btn btn-sm btn-ghost" onClick={() => setOpen(!open)}>
          {open ? 'Done' : 'Defaults'}
        </button>
      </div>
      {open && (
        <div className="stack-sm">
          <div className="field">
            <label htmlFor={id}>Send tickets from here to</label>
            <select
              id={id}
              className="select"
              value={defaults.sinkAccountId ?? ''}
              onChange={(e) =>
                onChange({
                  ...account,
                  defaults: { ...defaults, sinkAccountId: e.target.value || undefined },
                })
              }
            >
              <option value="">(last used)</option>
              {sinks.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <DefaultsFields
            defaults={defaults}
            templates={tpls}
            onChange={(next) => onChange({ ...account, defaults: next })}
          />
          <div className="row" style={END}>
            <button className="btn btn-sm btn-danger" onClick={onRemove}>
              Forget
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface DefaultsProps {
  defaults: AccountDefaults;
  templates: TaskTemplate[];
  onChange(defaults: AccountDefaults): void;
}

/** The defaults both kinds of account have. */
function DefaultsFields({ defaults, templates: tpls, onChange }: DefaultsProps) {
  const id = useId();
  return (
    <>
      <div className="field-inline">
        <div className="field">
          <label htmlFor={`${id}-tags`}>Always add tags</label>
          <input
            id={`${id}-tags`}
            className="input"
            placeholder="comma, separated"
            defaultValue={(defaults.tags ?? []).join(', ')}
            onChange={(e) => onChange({ ...defaults, tags: parseTags(e.target.value) })}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-project`}>Project / list</label>
          <input
            id={`${id}-project`}
            className="input"
            defaultValue={defaults.project ?? ''}
            onChange={(e) => onChange({ ...defaults, project: e.target.value || undefined })}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${id}-template`}>Template</label>
        <select
          id={`${id}-template`}
          className="select"
          value={defaults.templateId ?? ''}
          onChange={(e) => onChange({ ...defaults, templateId: e.target.value || undefined })}
        >
          <option value="">(default)</option>
          {tpls.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
