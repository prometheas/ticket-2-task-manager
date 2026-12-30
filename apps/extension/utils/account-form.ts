import type { FieldSpec, SinkAccount, TaskSink, Ticket } from '@t2tm/core';
import { newId } from './ids';

/** Secret fields are left out: there is no credential store to put them in yet. */
export function initialSettings(fields: readonly FieldSpec[]): Record<string, string> {
  return Object.fromEntries(
    fields
      .filter((field) => field.kind !== 'secret')
      .map((field) => [
        field.key,
        field.kind === 'select' ? (field.options?.[0]?.value ?? '') : '',
      ]),
  );
}

export function missingRequired(
  fields: readonly FieldSpec[],
  settings: Record<string, string>,
): FieldSpec[] {
  return fields.filter((field) => field.required && !settings[field.key]);
}

export function newSinkAccount(
  sink: TaskSink,
  label: string,
  settings: Record<string, string>,
  now: Date,
): SinkAccount {
  return {
    id: newId('snk'),
    sinkId: sink.id,
    label: label || sink.name,
    credentials: {},
    settings,
    defaults: {},
    createdAt: now.toISOString(),
  };
}

/** What the template preview renders. */
export const SAMPLE_TICKET: Ticket = {
  source: 'sample',
  instance: 'tracker.example',
  key: 'ABC-123',
  title: 'Checkout button unresponsive on mobile',
  url: 'https://tracker.example/browse/ABC-123',
  status: 'In Progress',
  type: 'Bug',
  priority: { label: 'High', level: 'high' },
  assignee: { name: 'Jane Doe' },
  reporter: { name: 'Sam Lee' },
  project: { key: 'ABC', name: 'Sample Project' },
  labels: ['frontend'],
  description: 'Tapping Checkout does nothing on small screens.\nSeen after adding an item to the cart.',
  dueDate: '2026-12-31',
  fidelity: 'api',
  fetchedAt: '2026-12-30T00:00:00.000Z',
};
