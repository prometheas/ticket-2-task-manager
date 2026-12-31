import type { SinkAccount, TaskTemplate, TrackerAccount } from '@t2tm/core';
import { useId } from 'react';
import { Field } from '@/components/Field';
import { relativeTime } from '@/utils/account-form';
import { registry } from '@/utils/registry';
import { DefaultsFields, NameField } from './DefaultsFields';
import { request, type Notify } from './request';
import { useDraft } from './useDraft';

interface Props {
  account: TrackerAccount;
  sinks: SinkAccount[];
  templates: TaskTemplate[];
  notify: Notify;
}

export function TrackerCard({ account, sinks, templates, notify }: Props) {
  const id = useId();
  const { identity } = account;
  const target = { kind: 'tracker', accountId: account.id } as const;

  const { draft, setDraft, commit } = useDraft(account, (next) =>
    request({ type: 'account:upsert', kind: 'tracker', account: next }, notify),
  );

  async function setSecret(fieldKey: string, value: string | null) {
    await request({ type: 'account:secret', ...target, fieldKey, value }, notify);
  }

  function forget() {
    if (!window.confirm(`Forget ${account.label}? Its saved token, if any, is deleted too.`)) return;
    void request({ type: 'account:remove', ...target }, notify);
  }

  async function toggle() {
    if (!draft) return setDraft(account);
    // On failure the form stays open under the error toast.
    if (await commit(draft)) setDraft(null);
  }

  return (
    <div className="card stack-sm">
      <div className="row">
        <div className="grow">
          <div className="row">
            <strong>{(draft ?? account).label}</strong>
            <span className="badge mono">{account.instance}</span>
          </div>
          <div className="small muted">
            {identity
              ? [identity.name, identity.email].filter(Boolean).join(' · ')
              : 'Identity unknown (not signed in when last seen)'}
          </div>
          <div className="small muted">
            Last seen {relativeTime(account.lastSeenAt ?? account.discoveredAt, new Date())}
          </div>
        </div>
        <button className="btn btn-sm btn-ghost" onClick={toggle}>
          {draft ? 'Done' : 'Edit'}
        </button>
      </div>
      {draft && (
        <div className="stack-sm">
          <NameField
            value={draft.label}
            onChange={(label) => setDraft({ ...draft, label })}
            onCommit={(label) => void commit({ ...draft, label })}
          />
          {registry.source(account.sourceId).settings.map((f) => {
            const edited = (value: string) => ({
              ...draft,
              settings: { ...draft.settings, [f.key]: value },
            });
            return (
              <Field
                key={f.key}
                spec={f}
                value={draft.settings[f.key] ?? ''}
                onChange={(value) => setDraft(edited(value))}
                onCommit={(value) => void commit(edited(value))}
                secret={{
                  isSet: Object.hasOwn(account.credentials, f.key),
                  onSave: (value) => setSecret(f.key, value),
                  onClear: () => setSecret(f.key, null),
                }}
              />
            );
          })}
          <div className="field">
            <label htmlFor={id}>Send tickets from here to</label>
            <select
              id={id}
              className="select"
              value={draft.defaults.sinkAccountId ?? ''}
              onChange={(e) => {
                const sinkAccountId = e.target.value || undefined;
                const next = { ...draft, defaults: { ...draft.defaults, sinkAccountId } };
                setDraft(next);
                void commit(next);
              }}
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
            defaults={draft.defaults}
            templates={templates}
            onChange={(defaults) => setDraft({ ...draft, defaults })}
            onCommit={(defaults) => void commit({ ...draft, defaults })}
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
