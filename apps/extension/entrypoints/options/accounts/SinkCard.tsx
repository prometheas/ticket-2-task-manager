import type { SinkAccount, TaskTemplate } from '@t2tm/core';
import { Field } from '@/components/Field';
import { registry } from '@/utils/registry';
import { DefaultsFields, NameField } from './DefaultsFields';
import { request, type Notify } from './request';
import { useDraft } from './useDraft';

const DELIVERY = { api: 'API', 'url-scheme': 'URL scheme', mail: 'Mail' } as const;

interface Props {
  account: SinkAccount;
  templates: TaskTemplate[];
  notify: Notify;
}

export function SinkCard({ account, templates, notify }: Props) {
  const sink = registry.sink(account.sinkId);
  const target = { kind: 'sink', accountId: account.id } as const;

  const { draft, setDraft, commit } = useDraft(account, (next) =>
    request({ type: 'account:upsert', kind: 'sink', account: next }, notify),
  );
  const shown = draft ?? account;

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

  async function toggle() {
    if (!draft) return setDraft(account);
    // On failure the form stays open under the error toast.
    if (!(await commit(draft))) return;
    setDraft(null);
    notify({ text: 'Saved.' });
  }

  return (
    <div className="card stack-sm">
      <div className="row">
        <div className="grow">
          <div className="row">
            <strong>{shown.label}</strong>
            <span className="badge">{sink.name}</span>
          </div>
          <div className="small muted">{DELIVERY[sink.delivery(shown)]}</div>
        </div>
        {sink.verify && (
          <button className="btn btn-sm" onClick={test}>
            Test
          </button>
        )}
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
          {sink.settings.map((f) => {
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
          <DefaultsFields
            defaults={draft.defaults}
            templates={templates}
            onChange={(defaults) => setDraft({ ...draft, defaults })}
            onCommit={(defaults) => void commit({ ...draft, defaults })}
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
