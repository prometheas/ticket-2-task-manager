import type { SinkCapabilities, TaskDraft } from '@t2tm/core';

const ALL: SinkCapabilities = { note: true, dueDate: true, tags: true, project: true, flag: true };

export function DraftEditor({ draft, onChange, caps = ALL, noteOpen = false }: { draft: TaskDraft; onChange: (d: TaskDraft) => void; caps?: SinkCapabilities; noteOpen?: boolean }) {
  const set = <K extends keyof TaskDraft>(k: K, v: TaskDraft[K]) => onChange({ ...draft, [k]: v });
  return (
    <div className="stack-sm">
      <div className="field">
        <label>Task</label>
        <input className="input" value={draft.title} onChange={(e) => set('title', e.target.value)} />
      </div>
      {caps.note && (
        <details open={noteOpen}>
          <summary>Note ({draft.note.split('\n').filter(Boolean).length} lines)</summary>
          <textarea className="textarea" style={{ marginTop: 6 }} value={draft.note} onChange={(e) => set('note', e.target.value)} rows={6} />
        </details>
      )}
      <div className="field-inline">
        {caps.tags && (
          <div className="field">
            <label>Tags</label>
            <input className="input" value={draft.tags.join(', ')} placeholder="comma, separated" onChange={(e) => set('tags', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} />
          </div>
        )}
        {caps.project && (
          <div className="field">
            <label>Project / list</label>
            <input className="input" value={draft.project ?? ''} placeholder="(app default)" onChange={(e) => set('project', e.target.value || undefined)} />
          </div>
        )}
      </div>
      <div className="field-inline">
        {caps.dueDate && (
          <div className="field">
            <label>Due</label>
            <input className="input" type="date" value={draft.dueDate ?? ''} onChange={(e) => set('dueDate', e.target.value || undefined)} />
          </div>
        )}
        {caps.flag && (
          <label className="check" style={{ alignSelf: 'end', paddingBottom: 8 }}>
            <input type="checkbox" checked={!!draft.flagged} onChange={(e) => set('flagged', e.target.checked)} /> Flag / priority
          </label>
        )}
      </div>
    </div>
  );
}
