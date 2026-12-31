import type { FieldSpec } from '@t2tm/core';
import { useId, useRef, useState, type FormEvent } from 'react';

export interface SecretControl {
  isSet: boolean;
  onSave(value: string): Promise<void>;
  onClear(): Promise<void>;
}

/** A write-only setting: it says whether a value is stored, never what it is. */
export function SecretField({ spec, isSet, onSave, onClear }: SecretControl & { spec: FieldSpec }) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  // A ref, so the typed secret never enters React state and goes away with the input.
  const input = useRef<HTMLInputElement>(null);

  function save(e: FormEvent) {
    e.preventDefault();
    // Pasted tokens often carry a newline or space; a blank value means Cancel.
    const value = input.current?.value.trim();
    setEditing(false);
    if (!value) return;
    void onSave(value);
  }

  return (
    <div className="field">
      <label htmlFor={id}>{spec.label}</label>
      <div className="row">
        <span className={`badge ${isSet ? 'badge-ok' : ''}`}>{isSet ? 'Set' : 'Not set'}</span>
        {!editing && (
          <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
            {isSet ? 'Replace' : 'Set'}
          </button>
        )}
        {!editing && isSet && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => void onClear()}>
            Clear
          </button>
        )}
      </div>
      {editing && (
        <form className="row" onSubmit={save}>
          <input
            ref={input}
            id={id}
            className="input grow"
            type="password"
            autoComplete="new-password"
            placeholder={spec.placeholder}
            required
            autoFocus
          />
          <button type="submit" className="btn btn-sm btn-primary">
            Save
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      )}
      {spec.help && <span className="small muted">{spec.help}</span>}
    </div>
  );
}
