import type { SinkAccount, TaskTemplate } from '@t2tm/core';
import { useState } from 'react';
import { Field } from '@/components/Field';
import { registry } from '@/utils/registry';
import { DefaultsFields, NameField } from './DefaultsFields';
import { request, type Notify } from './request';

const DELIVERY = { api: 'API', 'url-scheme': 'URL scheme', mail: 'Mail' } as const;

interface Props {
  account: SinkAccount;
  templates: TaskTemplate[];
  notify: Notify;
}

export function SinkCard({ account, templates, notify }: Props) {
  const sink = registry.sink(account.sinkId);
  const [open, setOpen] = useState(false);
  const target = { kind: 'sink', accountId: account.id } as const;

  const save = (next: SinkAccount) =>
    void request({ type: 'account:upsert', kind: 'sink', account: next }, notify);

  async function setSecret(fieldKey: string, value: string | null) {
    await request({ type: 'account:secret', ...target, fieldKey, value }, notify);
  }

  async function test() {
    const reply = await request({ type: 'sink:verify', sinkAccountId: account.id }, notify);
    if (reply) notify({ text: reply.message, kind: reply.ok ? 'ok' : 'error' });
  }

  function remove() {
    if (!window.confirm(`Remove ${account.label}? Its saved token, if any, is deleted too.`)) return;
    void request({ type: 'account:remove', ...target }, notify);
  }

  function toggle() {
    if (open) notify({ text: 'Saved.' });
    setOpen(!open);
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
        <button className="btn btn-sm btn-ghost" onClick={toggle}>
          {open ? 'Done' : 'Edit'}
        </button>
      </div>
      {open && (
        <div className="stack-sm">
          <NameField value={account.label} onChange={(label) => save({ ...account, label })} />
          {sink.settings.map((f) => (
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
          <DefaultsFields
            defaults={account.defaults}
            templates={templates}
            onChange={(defaults) => save({ ...account, defaults })}
          />
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn-sm btn-danger" onClick={remove}>
              Remove
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
