import { describe, expect, test } from 'vitest';
import type { Ticket } from '../../src/domain/ticket';
import { PLACEHOLDERS, ticketVars } from '../../src/template/vars';

const t: Ticket = {
  source: 'jira',
  instance: 'a.atlassian.net',
  key: 'A-1',
  title: 'T',
  url: 'https://a.atlassian.net/browse/A-1',
  status: 'Open',
  type: 'Bug',
  priority: { label: 'Highest', level: 'high' },
  assignee: { name: 'Ada', email: 'ada@example.com' },
  reporter: { name: 'Bob' },
  project: { key: 'A', name: 'Alpha' },
  labels: ['x', 'y'],
  description: 'D',
  dueDate: '2027-01-02',
  fidelity: 'api',
  fetchedAt: '2026-12-30T00:00:00Z',
};

describe('ticketVars', () => {
  test('ticketVars flattens identity names and project key/name', () =>
    expect(ticketVars(t, new Date('2026-12-30T10:00:00Z'))).toEqual({
      key: 'A-1',
      title: 'T',
      url: 'https://a.atlassian.net/browse/A-1',
      status: 'Open',
      type: 'Bug',
      priority: 'Highest',
      priorityLevel: 'high',
      assignee: 'Ada',
      reporter: 'Bob',
      project: 'A',
      projectName: 'Alpha',
      labels: 'x, y',
      instance: 'a.atlassian.net',
      source: 'jira',
      description: 'D',
      dueDate: '2027-01-02',
      today: '2026-12-30',
    }));

  test('missing optional fields are empty strings', () => {
    const bare: Ticket = {
      source: 'jira', instance: 'i', key: 'k', title: 't', url: 'u',
      labels: [], fidelity: 'url', fetchedAt: '2026-12-30T00:00:00Z',
    };
    const v = ticketVars(bare);
    for (const k of ['status', 'type', 'priority', 'priorityLevel', 'assignee', 'reporter',
      'project', 'projectName', 'labels', 'description', 'dueDate']) {
      expect(v[k]).toBe('');
    }
    expect(v.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('today is YYYY-MM-DD of the given clock', () =>
    expect(ticketVars(t, new Date('2026-12-30T10:00:00Z')).today).toBe('2026-12-30'));

  test('today is the local calendar date, not the UTC one', () =>
    expect(ticketVars(t, new Date(2026, 11, 31, 23, 30)).today).toBe('2026-12-31'));

  test('PLACEHOLDERS lists the same keys in the same order, each with help', () => {
    expect(PLACEHOLDERS.map((p) => p.key)).toEqual(Object.keys(ticketVars(t)));
    for (const p of PLACEHOLDERS) expect(p.help).toMatch(/^[^\n]+$/);
  });
});
