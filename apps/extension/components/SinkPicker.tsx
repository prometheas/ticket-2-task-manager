import type { SinkAccount } from '@t2tm/core';
import { registry } from '@/utils/registry';

export function SinkPicker({ accounts, value, onChange, onManage }: { accounts: SinkAccount[]; value?: string; onChange: (id: string) => void; onManage: () => void }) {
  if (accounts.length === 0) {
    return (
      <div className="card row-between">
        <span className="small">No task app connected yet.</span>
        <button className="btn btn-sm btn-primary" onClick={onManage}>Add one</button>
      </div>
    );
  }
  const current = accounts.find((a) => a.id === value);
  return (
    <div className="field">
      <label>Send to</label>
      <div className="row">
        <select className="select grow" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
          {accounts.map((a) => <option key={a.id} value={a.id}>{registry.sink(a.sinkId).glyph} {a.label}</option>)}
        </select>
        <button className="btn btn-ghost btn-sm" title="Manage destinations" onClick={onManage}>⚙︎</button>
      </div>
      {current && <span className="small muted">{registry.sink(current.sinkId).deliveryHint(current)}</span>}
    </div>
  );
}
