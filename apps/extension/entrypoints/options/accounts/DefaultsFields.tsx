import type { AccountDefaults, TaskTemplate } from '@t2tm/core';
import { useId, useState } from 'react';
import { parseTags } from '@/components/DraftEditor';
import { Field } from '@/components/Field';

interface NameProps {
  value: string;
  onChange(value: string): void;
  onCommit?(value: string): void;
}

export function NameField(props: NameProps) {
  return <Field spec={{ key: 'label', label: 'Name', kind: 'text' }} {...props} />;
}

interface Props {
  defaults: AccountDefaults;
  templates: TaskTemplate[];
  onChange(defaults: AccountDefaults): void;
  onCommit(defaults: AccountDefaults): void;
}

/** The defaults both kinds of account have. */
export function DefaultsFields({ defaults, templates, onChange, onCommit }: Props) {
  const id = useId();
  // The text as typed: rebuilding it from the parsed tags would eat each comma.
  const [tags, setTags] = useState(() => (defaults.tags ?? []).join(', '));
  return (
    <>
      <div className="field-inline">
        <div className="field">
          <label htmlFor={`${id}-tags`}>Always add tags</label>
          <input
            id={`${id}-tags`}
            className="input"
            placeholder="comma, separated"
            value={tags}
            onChange={(e) => {
              setTags(e.target.value);
              onChange({ ...defaults, tags: parseTags(e.target.value) });
            }}
            onBlur={() => onCommit(defaults)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-project`}>Project / list</label>
          <input
            id={`${id}-project`}
            className="input"
            value={defaults.project ?? ''}
            onChange={(e) => onChange({ ...defaults, project: e.target.value || undefined })}
            onBlur={() => onCommit(defaults)}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${id}-template`}>Template</label>
        <select
          id={`${id}-template`}
          className="select"
          value={defaults.templateId ?? ''}
          onChange={(e) => {
            const next = { ...defaults, templateId: e.target.value || undefined };
            onChange(next);
            onCommit(next);
          }}
        >
          <option value="">(default)</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
