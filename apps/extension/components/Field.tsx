import type { FieldSpec } from '@t2tm/core';
import { useId } from 'react';

interface Props {
  spec: FieldSpec;
  value: string;
  onChange(value: string): void;
}

/** One provider-declared setting. Secrets are not rendered: nothing can store them yet. */
export function Field({ spec, value, onChange }: Props) {
  const id = useId();
  if (spec.kind === 'secret') return null;
  return (
    <div className="field">
      <label htmlFor={id}>
        {spec.label}
        {spec.required && ' *'}
      </label>
      {spec.kind === 'select' ? (
        <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
          {spec.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        // Uncontrolled: storage reports a write late, which would move the caret.
        <input
          id={id}
          className="input"
          type={spec.kind}
          placeholder={spec.placeholder}
          defaultValue={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {spec.help && <span className="small muted">{spec.help}</span>}
    </div>
  );
}
