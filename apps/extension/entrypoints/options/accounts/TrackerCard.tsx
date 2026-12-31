import type { SinkAccount, TaskTemplate, TrackerAccount } from '@t2tm/core';
import { useId, useState } from 'react';
import { Field } from '@/components/Field';
import { relativeTime } from '@/utils/account-form';
import { registry } from '@/utils/registry';
import { DefaultsFields, NameField } from './DefaultsFields';
import { request, type Notify } from './request';

interface Props {
  account: TrackerAccount;
  sinks: SinkAccount[];
  templates: TaskTemplate[];
  notify: Notify;
}

export function TrackerCard({ account, sinks, templates, notify }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { identity, defaults } = account;
  const target = { kind: 'tracker', accountId: account.id } as const;

  const save = (next: TrackerAccount) =>
    void request({ type: 'account:upsert', kind: 'tracker', account: next }, notify);

  async function setSecret(fieldKey: string, value: string | null) {
    await request({ type: 'account:secret', ...target, fieldKey, value }, notify);
  }

  function forget() {
    if (!window.confirm(`Forget ${account.label}? Its saved token, if any, is deleted too.`)) return;
    void request({ type: 'account:remove', ...target }, notify);
  }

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
              ? `${identity.name}${identity.email ? ' · ' + identity.email : ''}`
              : 'Identity unknown (not signed in when last seen)'}
          </div>
          <div className="small muted">
            Last seen {relativeTime(account.lastSeenAt ?? account.discoveredAt, new Date())}
          </div>
        </div>
        <button className="btn btn-sm btn-ghost" onClick={() => setOpen(!open)}>
          {open ? 'Done' : 'Edit'}
        </button>
      </div>
      {open && (
        <div className="stack-sm">
          <NameField value={account.label} onChange={(label) => save({ ...account, label })} />
          {registry.source(account.sourceId).settings.map((f) => (
            <Field
              key={f.key}
              spec={f}
              value={account.settings[f.key] ?? ''}
              onChange={(value) =>
                save({ ...account, settings: { ...account.settings, [f.key]: value } })
              }
              secret={{
                isSet: Object.hasOwn(account.credentials, f.key),
                onSave: (value) => setSecret(f.key, value),
                onClear: () => setSecret(f.key, null),
              }}
            />
          ))}
          <div className="field">
            <label htmlFor={id}>Send tickets from here to</label>
            <select
              id={id}
              className="select"
              value={defaults.sinkAccountId ?? ''}
              onChange={(e) =>
                save({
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
            templates={templates}
            onChange={(next) => save({ ...account, defaults: next })}
          />
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn-sm btn-danger" onClick={forget}>
              Forget
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
