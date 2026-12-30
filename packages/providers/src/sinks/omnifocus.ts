import type { TaskSink } from '@t2tm/core';
import { qs } from './url-scheme';

export const omnifocus: TaskSink = {
  id: 'omnifocus',
  name: 'OmniFocus',
  settings: [
    {
      key: 'channel',
      label: 'Delivery',
      kind: 'select',
      required: true,
      options: [
        { value: 'url', label: 'URL scheme (OmniFocus on this Mac)' },
        { value: 'maildrop', label: 'Mail Drop (opens your mail app)' },
      ],
    },
    {
      key: 'maildrop',
      label: 'Mail Drop address',
      kind: 'email',
      placeholder: 'you.abc123@sync.omnigroup.com',
      help: 'Only for Mail Drop delivery.',
    },
  ],
  capabilities: {
    note: {},
    url: 'in-note',
    dueDate: { time: false },
    tags: { shape: 'single', separator: ',' },
    project: { shape: 'free-text' },
    flag: true,
    priority: false,
  },
  delivery: (account) => (account.settings.channel === 'maildrop' ? 'mail' : 'url-scheme'),
  async send(draft, account) {
    if (account.settings.channel === 'maildrop') {
      const to = account.settings.maildrop;
      if (!to) {
        return { kind: 'error', retryable: false, message: `${account.label} has no Mail Drop address.` };
      }
      const body = draft.tags.length ? `${draft.note}\n\nTags: ${draft.tags.join(', ')}` : draft.note;
      return {
        kind: 'open-url',
        url: `mailto:${encodeURIComponent(to)}?${qs({ subject: draft.title, body })}`,
      };
    }
    const query = qs({
      name: draft.title,
      note: draft.note,
      project: draft.project,
      context: draft.tags[0],
      due: draft.dueDate,
      flag: draft.flagged,
      autosave: true,
    });
    return { kind: 'open-url', url: `omnifocus:///add?${query}` };
  },
};
