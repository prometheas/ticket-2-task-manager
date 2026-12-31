import type { FieldSpec, TaskSink } from '@t2tm/core';
import { describe, expect, it } from 'vitest';
import {
  initialSettings,
  instanceAllowed,
  missingRequired,
  newSinkAccount,
  normalizeInstance,
  relativeTime,
  trimCommit,
} from '../utils/account-form';
import { registry } from '../utils/registry';

const FIELDS: FieldSpec[] = [
  {
    key: 'channel',
    label: 'Channel',
    kind: 'select',
    required: true,
    options: [
      { value: 'first', label: 'First' },
      { value: 'second', label: 'Second' },
    ],
  },
  { key: 'address', label: 'Address', kind: 'email' },
  { key: 'token', label: 'Token', kind: 'secret' },
];

const SINK: TaskSink = {
  id: 'fake',
  name: 'Fake App',
  settings: FIELDS,
  capabilities: {
    url: 'in-note',
    note: false,
    dueDate: false,
    tags: false,
    project: false,
    flag: false,
    priority: false,
  },
  delivery: () => 'api',
  send: async () => ({ kind: 'error', message: 'unused', retryable: false }),
};

const NOW = new Date('2026-12-30T10:00:00.000Z');

describe('initialSettings', () => {
  it('takes the first option of a select, blanks text and leaves secrets out', () => {
    expect(initialSettings(FIELDS)).toEqual({ channel: 'first', address: '' });
  });

  it('blanks a select that has no options', () => {
    expect(initialSettings([{ key: 'list', label: 'List', kind: 'select' }])).toEqual({ list: '' });
  });
});

describe('missingRequired', () => {
  it('reports a required field with no value', () => {
    expect(missingRequired(FIELDS, { channel: '' })).toEqual([FIELDS[0]]);
  });

  it('accepts filled required fields and blank optional ones', () => {
    expect(missingRequired(FIELDS, { channel: 'second', address: '' })).toEqual([]);
  });
});

describe('newSinkAccount', () => {
  it('builds an account for the sink', () => {
    const account = newSinkAccount(SINK, 'Work', { channel: 'second' }, NOW);
    expect(account).toEqual({
      id: account.id,
      sinkId: 'fake',
      label: 'Work',
      credentials: {},
      settings: { channel: 'second' },
      defaults: {},
      createdAt: '2026-12-30T10:00:00.000Z',
    });
    expect(account.id).toMatch(/^snk_/);
  });

  it('falls back to the sink name for the label', () => {
    expect(newSinkAccount(SINK, '', {}, NOW).label).toBe('Fake App');
  });
});

describe('normalizeInstance', () => {
  it.each([
    ['acme.atlassian.net', 'acme.atlassian.net'],
    ['https://ACME.atlassian.net/browse/X-1', 'acme.atlassian.net'],
    ['127.0.0.1:4173', '127.0.0.1:4173'],
    ['   ', null],
    ['not a host', null],
  ])('normalizeInstance(%s)', (input, expected) =>
    expect(normalizeInstance(input)).toBe(expected),
  );
});

describe('instanceAllowed', () => {
  const rules = registry.hostRules();

  it('instanceAllowed accepts Atlassian Cloud and the demo hosts', () => {
    for (const instance of ['acme.atlassian.net', 'localhost:4173', '127.0.0.1:4173']) {
      expect(instanceAllowed(instance, rules)).toBe(true);
    }
  });

  it('instanceAllowed refuses other hosts', () =>
    expect(instanceAllowed('jira.company.com', rules)).toBe(false));
});

describe('relativeTime', () => {
  it.each([
    [30, 'just now'],
    [5 * 60, '5 min ago'],
    [3 * 3600, '3 h ago'],
    [2 * 86400, '2 d ago'],
  ])('relativeTime after %ds', (seconds, expected) => {
    const then = new Date(NOW.getTime() - seconds * 1000).toISOString();
    expect(relativeTime(then, NOW)).toBe(expected);
  });
});

describe('trimCommit', () => {
  it('trims typed values', () => {
    expect(trimCommit('text', '  Work ')).toBe('Work');
    expect(trimCommit('email', ' a@b.c\n')).toBe('a@b.c');
    expect(trimCommit('url', 'https://x.example ')).toBe('https://x.example');
  });

  it('leaves a select value alone', () => {
    expect(trimCommit('select', ' first ')).toBe(' first ');
  });
});
