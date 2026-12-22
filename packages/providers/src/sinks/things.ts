import type { TaskSink } from '@t2tm/core';
import { qs } from './url-scheme';

export const things: TaskSink = {
  id: 'things',
  name: 'Things 3',
  glyph: '🔵',
  settingsFields: [
    { key: 'list', label: 'Default list', kind: 'text', placeholder: 'Inbox, or a project / area name', help: 'Optional. Leave blank for Inbox.' },
  ],
  capabilities: { note: true, dueDate: true, tags: true, project: true, flag: false },
  deliveryHint: () => 'Opens things:///add on this Mac',
  async send(task, account) {
    const url = `things:///add?${qs({
      title: task.title,
      notes: task.note,
      deadline: task.dueDate,
      tags: task.tags.join(','),
      list: task.project || account.settings.list,
    })}`;
    return { kind: 'open-url', url, message: 'Handed to Things.' };
  },
};
