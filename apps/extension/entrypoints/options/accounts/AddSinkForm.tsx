import type { SinkAccount } from '@t2tm/core';
import { useState } from 'react';
import { Field } from '@/components/Field';
import { initialSettings, missingRequired, newSinkAccount } from '@/utils/account-form';
import { registry } from '@/utils/registry';
import { NameField } from './DefaultsFields';

interface Props {
  sinkId: string;
  onCancel(): void;
  onSave(account: SinkAccount): Promise<void>;
}

export function AddSinkForm({ sinkId, onCancel, onSave }: Props) {
  const sink = registry.sink(sinkId);
  const fields = sink.settings.filter((f) => f.kind !== 'secret');
  const [label, setLabel] = useState(sink.name);
  const [settings, setSettings] = useState(() => initialSettings(fields));
  // One account per submit, however often Save is clicked.
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    await onSave(newSinkAccount(sink, label, settings, new Date()));
    setBusy(false);
  }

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
      {fields.length < sink.settings.length && (
        <p className="small muted">Tokens can be added after saving.</p>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button
          className="btn btn-primary"
          disabled={busy || missingRequired(fields, settings).length > 0}
          onClick={save}
        >
          Save
        </button>
      </div>
    </div>
  );
}
