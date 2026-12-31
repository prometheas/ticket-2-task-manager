import {
  buildDraft,
  DEFAULT_TEMPLATE,
  PLACEHOLDERS,
  type TaskDraft,
  type TaskTemplate,
} from '@t2tm/core';
import { useId, useState } from 'react';
import { parseTags } from '@/components/DraftEditor';
import { useStorage } from '@/hooks/useStorage';
import { SAMPLE_TICKET } from '@/utils/account-form';
import { newId } from '@/utils/ids';
import { sameTemplateContent, templateSavable } from '@/utils/page-flow';
import { templates } from '@/utils/storage';

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function Templates() {
  const [list, setList] = useStorage(templates);
  const [selectedId, setSelectedId] = useState(DEFAULT_TEMPLATE.id);
  // What was last typed. It can be ahead of storage while a section tag is half typed.
  const [edited, setEdited] = useState<TaskTemplate>();
  // Bumped on reset so the editor remounts with the restored default.
  const [resetCount, setResetCount] = useState(0);
  // A failed storage write, shown in place of the save state.
  const [writeError, setWriteError] = useState<string>();
  // The inputs take their first value only, so wait for storage.
  if (!list) return null;
  const selected = list.find((t) => t.id === selectedId) ?? list[0] ?? DEFAULT_TEMPLATE;

  const shown = edited?.id === selected.id ? edited : selected;
  const savable = templateSavable(shown);
  // A draft counts, so the button is still there while an edit is unsaved.
  const showReset =
    selected.id === DEFAULT_TEMPLATE.id &&
    (edited?.id === DEFAULT_TEMPLATE.id || !sameTemplateContent(selected, DEFAULT_TEMPLATE));

  function change(next: TaskTemplate) {
    setEdited(next);
    // A stored template must parse: open tabs build drafts from it at once.
    if (templateSavable(next).ok) {
      setList((list ?? []).map((t) => (t.id === next.id ? next : t))).then(
        () => setWriteError(undefined),
        (e: unknown) => setWriteError(messageOf(e)),
      );
    }
  }

  async function resetToDefault() {
    try {
      await setList(
        (list ?? []).map((t) => (t.id === DEFAULT_TEMPLATE.id ? DEFAULT_TEMPLATE : t)),
      );
    } catch (e) {
      setWriteError(messageOf(e));
      return;
    }
    setWriteError(undefined);
    setEdited(undefined);
    setResetCount((n) => n + 1);
  }

  async function duplicate() {
    const copy = { ...selected, id: newId('tpl'), name: `${selected.name} copy` };
    await setList([...(list ?? []), copy]);
    setSelectedId(copy.id);
  }

  return (
    <div className="stack">
      <p className="small muted">
        Templates shape the task. Pick one per tracker account or per task app in Accounts.
        Placeholders look like <span className="mono">{'{{key}}'}</span>.
      </p>
      <div className="row">
        <select
          className="select"
          aria-label="Template"
          style={{ maxWidth: 260 }}
          value={selected.id}
          onChange={(e) => setSelectedId(e.target.value)}
        >
          {list.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <button className="btn btn-sm" onClick={duplicate}>
          Duplicate
        </button>
        {selected.id !== DEFAULT_TEMPLATE.id && (
          <button
            className="btn btn-sm btn-danger"
            onClick={() => {
              setSelectedId(DEFAULT_TEMPLATE.id);
              void setList(list.filter((t) => t.id !== selected.id));
            }}
          >
            Delete
          </button>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div className="stack-sm">
          <Editor key={`${selected.id}:${resetCount}`} template={shown} onChange={change} />
          <p className="small muted">
            {writeError
              ? `Not saved: ${writeError}`
              : savable.ok
                ? 'Saved'
                : `Not saved: ${savable.reason}`}
          </p>
          {showReset && (
            <button className="btn btn-sm" onClick={resetToDefault}>
              Reset to default
            </button>
          )}
        </div>
        <div className="stack-sm">
          <h3>Preview with a sample ticket</h3>
          <Preview template={shown} />
          <h3>Placeholders</h3>
          <table className="table small">
            <tbody>
              {PLACEHOLDERS.map((p) => (
                <tr key={p.key}>
                  <td className="mono">{`{{${p.key}}}`}</td>
                  <td className="muted">{p.help}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface EditorProps {
  template: TaskTemplate;
  onChange(template: TaskTemplate): void;
}

function Editor({ template, onChange }: EditorProps) {
  const id = useId();
  const set = (change: Partial<TaskTemplate>) => onChange({ ...template, ...change });
  return (
    <div className="stack-sm">
      <div className="field">
        <label htmlFor={`${id}-name`}>Name</label>
        <input
          id={`${id}-name`}
          className="input"
          defaultValue={template.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-title`}>Task title</label>
        <input
          id={`${id}-title`}
          className="input mono"
          defaultValue={template.title}
          onChange={(e) => set({ title: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-note`}>Note</label>
        <textarea
          id={`${id}-note`}
          className="textarea mono"
          rows={8}
          defaultValue={template.note}
          onChange={(e) => set({ note: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-tags`}>Tags</label>
        <input
          id={`${id}-tags`}
          className="input mono"
          defaultValue={template.tags.join(', ')}
          onChange={(e) => set({ tags: parseTags(e.target.value) })}
        />
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={template.carryDueDate}
          onChange={(e) => set({ carryDueDate: e.target.checked })}
        />
        Carry the ticket's due date over
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={template.carryPriority}
          onChange={(e) => set({ carryPriority: e.target.checked })}
        />
        Carry the ticket's priority over
      </label>
    </div>
  );
}

function Preview({ template }: { template: TaskTemplate }) {
  let draft: TaskDraft;
  try {
    draft = buildDraft(SAMPLE_TICKET, null, null, template);
  } catch (e) {
    // A half-typed section does not parse.
    return (
      <div className="card small">
        {e instanceof Error ? e.message : String(e)}. Changes are not saved until this is fixed.
      </div>
    );
  }
  return (
    <div className="card stack-sm">
      <strong>{draft.title}</strong>
      <pre className="preview">{draft.note}</pre>
      <div className="row wrap small">
        {draft.tags.map((tag) => (
          <span key={tag} className="badge">
            {tag}
          </span>
        ))}
        {draft.dueDate && <span className="badge">due {draft.dueDate}</span>}
        {draft.priority && <span className="badge">{draft.priority} priority</span>}
      </div>
    </div>
  );
}
