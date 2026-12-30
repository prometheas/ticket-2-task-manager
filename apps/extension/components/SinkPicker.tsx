import type { SinkAccount } from '@t2tm/core';

interface Props {
  accounts: readonly SinkAccount[];
  value: string | undefined;
  onChange(id: string): void;
  onManage(): void;
}

export function SinkPicker({ accounts, value, onChange, onManage }: Props) {
  if (accounts.length === 0) {
    return (
      <div className="card row-between">
        <span className="small">No task app connected yet.</span>
        <button className="btn btn-sm btn-primary" onClick={onManage}>
          Add one
        </button>
      </div>
    );
  }
  return (
    <div className="field">
      <label htmlFor="t2t-sink">Send to</label>
      <div className="row">
        <select
          id="t2t-sink"
          className="select grow"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.label}
            </option>
          ))}
        </select>
        <button className="btn btn-ghost btn-sm" title="Settings" onClick={onManage}>
          ⚙︎
        </button>
      </div>
    </div>
  );
}
