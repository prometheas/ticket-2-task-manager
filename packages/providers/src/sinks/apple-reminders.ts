import type { TaskSink } from '@t2tm/core';
import { qs } from './url-scheme';

export const DEFAULT_SHORTCUT = 'Add Reminder from Ticket';

/**
 * Apple Reminders has no public "add" URL scheme, so we hand a JSON payload to
 * a user-made Shortcut via shortcuts://run-shortcut. The Shortcut parses the
 * dictionary and runs "Add New Reminder". Recipe lives in README.md.
 */
export interface ReminderPayload {
  title: string;
  notes: string;
  /** ISO date YYYY-MM-DD, or absent. */
  due?: string;
  /** Reminders list name, or absent for the Shortcut's own choice. */
  list?: string;
  flagged: boolean;
  /** Link back to the ticket; maps onto the reminder URL field. */
  url: string;
  /** Comma-separated; Shortcuts cannot set tags today, kept for future use. */
  tags: string;
}

export function reminderPayload(task: Parameters<TaskSink['send']>[0], defaultList?: string): ReminderPayload {
  const list = task.project || defaultList || undefined;
  return {
    title: task.title,
    notes: task.note,
    ...(task.dueDate ? { due: task.dueDate } : {}),
    ...(list ? { list } : {}),
    flagged: Boolean(task.flagged),
    url: task.url ?? '',
    tags: task.tags.join(','),
  };
}

export const appleReminders: TaskSink = {
  id: 'apple-reminders',
  name: 'Apple Reminders',
  glyph: '🔔',
  settingsFields: [
    { key: 'shortcut', label: 'Shortcut name', kind: 'text', placeholder: DEFAULT_SHORTCUT, help: `Name of the Shortcut that receives the task as JSON and runs "Add New Reminder". Blank uses "${DEFAULT_SHORTCUT}". Recipe in the README.` },
    { key: 'list', label: 'Default list', kind: 'text', placeholder: 'Reminders, Work, …', help: 'Optional. Passed to the Shortcut as "list".' },
  ],
  capabilities: { note: true, dueDate: true, tags: false, project: true, flag: true },
  deliveryHint: (account) => `Runs the "${account.settings.shortcut || DEFAULT_SHORTCUT}" Shortcut on this device`,
  async send(task, account) {
    const name = account.settings.shortcut || DEFAULT_SHORTCUT;
    const url = `shortcuts://run-shortcut?${qs({
      name,
      input: 'text',
      text: JSON.stringify(reminderPayload(task, account.settings.list)),
    })}`;
    return { kind: 'open-url', url, message: `Handed to Shortcuts (${name}).` };
  },
};
