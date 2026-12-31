import type { AccountDefaults, TaskTemplate } from '@t2tm/core';
import { useId } from 'react';
import { parseTags } from '@/components/DraftEditor';
import { Field } from '@/components/Field';

export function NameField({ value, onChange }: { value: string; onChange(value: string): void }) {
  return (
    <Field
      spec={{ key: 'label', label: 'Name', kind: 'text' }}
      value={value}
      onChange={onChange}
    />
  );
}

interface Props {
  defaults: AccountDefaults;
  templates: TaskTemplate[];
  onChange(defaults: AccountDefaults): void;
}

/** The defaults both kinds of account have. */
export function DefaultsFields({ defaults, templates, onChange }: Props) {
  const id = useId();
  return (
    <>
      <div className="field-inline">
        <div className="field">
          <label htmlFor={`${id}-tags`}>Always add tags</label>
          <input
            id={`${id}-tags`}
            className="input"
            placeholder="comma, separated"
            defaultValue={(defaults.tags ?? []).join(', ')}
            onChange={(e) => onChange({ ...defaults, tags: parseTags(e.target.value) })}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-project`}>Project / list</label>
          <input
            id={`${id}-project`}
            className="input"
            defaultValue={defaults.project ?? ''}
            onChange={(e) => onChange({ ...defaults, project: e.target.value || undefined })}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${id}-template`}>Template</label>
        <select
          id={`${id}-template`}
          className="select"
          value={defaults.templateId ?? ''}
          onChange={(e) => onChange({ ...defaults, templateId: e.target.value || undefined })}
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
