import type { SinkCapabilities, TaskDraft } from '@t2tm/core';

interface Props {
  draft: TaskDraft;
  onChange(draft: TaskDraft): void;
  /** Absent while no task app is chosen: every field is shown. */
  caps: SinkCapabilities | undefined;
}

export function parseTags(text: string): string[] {
  return text
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

/** The tags input is uncontrolled, so give this a `key` that changes when the draft is rebuilt. */
export function DraftEditor({ draft, onChange, caps }: Props) {
  const set = (change: Partial<TaskDraft>) => onChange({ ...draft, ...change });
  return (
    <div className="stack-sm">
      <div className="field">
        <label htmlFor="t2t-title">Task</label>
        <input
          id="t2t-title"
          className="input"
          value={draft.title}
          onChange={(e) => set({ title: e.target.value })}
        />
      </div>
      {caps?.note !== false && (
        <details>
          <summary>Note ({draft.note.split('\n').filter(Boolean).length} lines)</summary>
          <textarea
            className="textarea"
            aria-label="Note"
            rows={6}
            value={draft.note}
            onChange={(e) => set({ note: e.target.value })}
          />
        </details>
      )}
      <div className="field-inline">
        {caps?.tags !== false && (
          <div className="field">
            <label htmlFor="t2t-tags">Tags</label>
            {/* Controlled by the parsed list, it would eat each comma as it is typed. */}
            <input
              id="t2t-tags"
              className="input"
              defaultValue={draft.tags.join(', ')}
              placeholder="comma, separated"
              onChange={(e) => set({ tags: parseTags(e.target.value) })}
            />
          </div>
        )}
        {caps?.project !== false && (
          <div className="field">
            <label htmlFor="t2t-project">Project</label>
            <input
              id="t2t-project"
              className="input"
              value={draft.project ?? ''}
              placeholder="(app default)"
              onChange={(e) => set({ project: e.target.value || undefined })}
            />
          </div>
        )}
      </div>
      <div className="field-inline">
        {caps?.dueDate !== false && (
          <div className="field">
            <label htmlFor="t2t-due">Due date</label>
            <input
              id="t2t-due"
              className="input"
              type="date"
              value={draft.dueDate ?? ''}
              onChange={(e) => set({ dueDate: e.target.value || undefined })}
            />
          </div>
        )}
        {caps?.flag !== false && (
          <label className="check" style={{ alignSelf: 'end', paddingBottom: 8 }}>
            <input
              type="checkbox"
              checked={draft.flagged}
              onChange={(e) => set({ flagged: e.target.checked })}
            />
            Flag
          </label>
        )}
      </div>
    </div>
  );
}
