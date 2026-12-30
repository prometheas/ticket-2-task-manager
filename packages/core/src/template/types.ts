export interface TaskTemplate {
  id: string;
  name: string;
  title: string;
  note: string;
  tags: string[];
  carryDueDate: boolean;
  carryPriority: boolean;
}

export const DEFAULT_TEMPLATE: TaskTemplate = {
  id: 'default',
  name: 'Default',
  title: '{{key}}: {{title}}',
  note: '{{url}}{{#status}}\n\nStatus: {{status}}{{/status}}{{#assignee}}\nAssignee: {{assignee}}{{/assignee}}{{#description}}\n\n{{description}}{{/description}}',
  tags: ['{{project}}'],
  carryDueDate: true,
  carryPriority: true,
};

export type TemplateNode =
  | { kind: 'text'; text: string }
  | { kind: 'var'; name: string }
  | { kind: 'section'; name: string; inverted: boolean; children: TemplateNode[] };

export class TemplateError extends Error {
  readonly offset: number;

  constructor(message: string, offset: number) {
    super(message);
    this.name = 'TemplateError';
    this.offset = offset;
  }
}
