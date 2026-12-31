import {
  hostRuleMatches,
  type FieldSpec,
  type HostRule,
  type SinkAccount,
  type TaskSink,
  type Ticket,
} from '@t2tm/core';
import { newId } from './ids';

/** Secret fields are left out: they are stored apart, once the account exists. */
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

/** A typed value as it should be stored; a picked option is kept as declared. */
export function trimCommit(kind: FieldSpec['kind'], value: string): string {
  return kind === 'select' ? value : value.trim();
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

/** The lowercase host of a typed address or URL, or `null` when there is none. */
export function normalizeInstance(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  try {
    return new URL(text.includes('://') ? text : `https://${text}`).host.toLowerCase() || null;
  } catch {
    return null;
  }
}

/** Whether a source's host rules cover the instance. */
export function instanceAllowed(instance: string, rules: readonly HostRule[]): boolean {
  return rules.some(
    (rule) =>
      hostRuleMatches(rule, `https://${instance}/`) || hostRuleMatches(rule, `http://${instance}/`),
  );
}

export function relativeTime(iso: string, now: Date): string {
  const seconds = Math.floor((now.getTime() - Date.parse(iso)) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86400)} d ago`;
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
