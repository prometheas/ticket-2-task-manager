import type { TaskSink } from '@t2tm/core';

const API = 'https://api.todoist.com/api/v1';

export const todoist: TaskSink = {
  id: 'todoist',
  name: 'Todoist',
  glyph: '🔴',
  settingsFields: [
    { key: 'token', label: 'API token', kind: 'secret', required: true, help: 'Todoist › Settings › Integrations › Developer.' },
    { key: 'projectId', label: 'Project ID', kind: 'text', help: 'Optional. Blank sends to Inbox.' },
  ],
  capabilities: { note: true, dueDate: true, tags: true, project: false, flag: true },
  deliveryHint: () => 'Creates the task via the Todoist API',
  async send(task, account, ctx) {
    const res = await ctx.fetch(`${API}/tasks`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${account.settings.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: task.title,
        description: task.note,
        labels: task.tags,
        due_date: task.dueDate,
        priority: task.flagged ? 4 : undefined,
        project_id: account.settings.projectId || undefined,
      }),
    });
    if (!res.ok) return { kind: 'error', message: `Todoist said ${res.status}: ${(await res.text()).slice(0, 200)}` };
    const j = (await res.json()) as { id: string; url?: string };
    return { kind: 'created', url: j.url ?? `https://app.todoist.com/app/task/${j.id}`, message: 'Task created in Todoist.' };
  },
  async verify(account, ctx) {
    const res = await ctx.fetch(`${API}/user`, { headers: { Authorization: `Bearer ${account.settings.token}` } });
    if (!res.ok) return { ok: false, message: `Token rejected (${res.status}).` };
    const j = (await res.json()) as { full_name?: string; email?: string };
    return { ok: true, message: `Connected as ${j.full_name ?? j.email ?? 'unknown user'}.` };
  },
};
