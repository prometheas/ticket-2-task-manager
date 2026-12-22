import type { TaskSink } from '@t2tm/core';
import { qs } from './url-scheme';

export const omnifocus: TaskSink = {
  id: 'omnifocus',
  name: 'OmniFocus',
  glyph: '🟪',
  settingsFields: [
    {
      key: 'channel', label: 'Delivery', kind: 'select', required: true,
      options: [
        { value: 'url', label: 'URL scheme (OmniFocus installed on this Mac)' },
        { value: 'maildrop', label: 'Mail Drop (works anywhere, opens your mail app)' },
      ],
    },
    { key: 'maildrop', label: 'Mail Drop address', kind: 'email', placeholder: 'you.abc123@sync.omnigroup.com', help: 'Only for Mail Drop delivery.' },
  ],
  capabilities: { note: true, dueDate: true, tags: true, project: true, flag: true },
  deliveryHint(a) {
    return a.settings.channel === 'maildrop' ? `Emails ${a.settings.maildrop || '(no address set)'}` : 'Opens omnifocus:///add on this Mac';
  },
  async send(task, account) {
    if (account.settings.channel === 'maildrop') {
      const to = account.settings.maildrop;
      if (!to) return { kind: 'error', message: 'Mail Drop address missing on this OmniFocus account.' };
      const url = `mailto:${encodeURIComponent(to)}?${qs({ subject: task.title, body: task.note })}`;
      return { kind: 'open-url', url, message: 'Opened your mail app with a Mail Drop message. Hit send.' };
    }
    const url = `omnifocus:///add?${qs({
      name: task.title,
      note: task.note,
      project: task.project,
      context: task.tags.join(','),
      due: task.dueDate,
      flag: task.flagged,
      autosave: true,
    })}`;
    return { kind: 'open-url', url, message: 'Handed to OmniFocus.' };
  },
};
