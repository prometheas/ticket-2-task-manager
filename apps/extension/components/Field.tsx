import type { FieldSpec } from '@t2tm/core';
import { useId } from 'react';
import { trimCommit } from '@/utils/account-form';
import { SecretField, type SecretControl } from './SecretField';

interface Props {
  spec: FieldSpec;
  value: string;
  onChange(value: string): void;
  /** The value is ready to store: a text input lost focus, or an option was picked. */
  onCommit?(value: string): void;
  /** Only for saved accounts: without it a secret field renders nothing. */
  secret?: SecretControl;
}

/** One provider-declared setting. A secret never takes or shows `value`. */
export function Field({ spec, value, onChange, onCommit, secret }: Props) {
  const id = useId();
  if (spec.kind === 'secret') return secret ? <SecretField spec={spec} {...secret} /> : null;
  return (
    <div className="field">
      <label htmlFor={id}>
        {spec.label}
        {spec.required && ' *'}
      </label>
      {spec.kind === 'select' ? (
        <select
          id={id}
          className="select"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            onCommit?.(e.target.value);
          }}
        >
          {spec.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          className="input"
          type={spec.kind}
          placeholder={spec.placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => {
            const next = trimCommit(spec.kind, e.target.value);
            // The draft too, or a later commit of another field would store the raw text.
            if (next !== e.target.value) onChange(next);
            onCommit?.(next);
          }}
        />
      )}
      {spec.help && <span className="small muted">{spec.help}</span>}
    </div>
  );
}
