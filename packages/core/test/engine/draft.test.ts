import { describe, expect, it } from 'vitest';
import type { SinkAccount, TrackerAccount } from '../../src/domain/account';
import type { Ticket } from '../../src/domain/ticket';
import { resolveDefaults } from '../../src/engine/defaults';
import { buildDraft } from '../../src/engine/draft';
import { DEFAULT_TEMPLATE, type TaskTemplate } from '../../src/template/types';

const NOW = new Date('2026-03-04T05:06:07Z');

function tracker(defaults: TrackerAccount['defaults'] = {}): TrackerAccount {
  return {
    id: 't1',
    sourceId: 'jira',
    instance: 'example.atlassian.net',
    label: 'Work Jira',
    credentials: {},
    settings: {},
    defaults,
    discoveredAt: '2026-01-01T00:00:00Z',
  };
}

function sink(defaults: SinkAccount['defaults'] = {}): SinkAccount {
  return {
    id: 's1',
    sinkId: 'things',
    label: 'Things',
    credentials: {},
    settings: {},
    defaults,
    createdAt: '2026-01-01T00:00:00Z',
  };
}

function ticket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    source: 'jira',
    instance: 'example.atlassian.net',
    key: 'ABC-123',
    title: 'Fix the thing',
    url: 'https://example.atlassian.net/browse/ABC-123',
    labels: [],
    fidelity: 'api',
    fetchedAt: '2026-03-04T00:00:00Z',
    ...overrides,
  };
}

function template(overrides: Partial<TaskTemplate> = {}): TaskTemplate {
  return { ...DEFAULT_TEMPLATE, ...overrides };
}

describe('resolveDefaults', () => {
  it('falls back to the default template and no tags without accounts', () => {
    expect(resolveDefaults(null, null)).toStrictEqual({ templateId: 'default', tags: [] });
  });

  it('uses the given fallback template id', () => {
    expect(resolveDefaults(tracker(), sink(), 'mine')).toStrictEqual({ templateId: 'mine', tags: [] });
  });

  it('prefers tracker templateId and project over sink', () => {
    const result = resolveDefaults(
      tracker({ sinkAccountId: 's1', templateId: 'a', project: 'P1' }),
      sink({ templateId: 'b', project: 'P2' }),
    );
    expect(result).toStrictEqual({ sinkAccountId: 's1', templateId: 'a', project: 'P1', tags: [] });
  });

  it('takes templateId and project from the sink when the tracker has none', () => {
    const result = resolveDefaults(tracker(), sink({ templateId: 'b', project: 'P2' }), 'c');
    expect(result).toStrictEqual({ templateId: 'b', project: 'P2', tags: [] });
  });

  it('concatenates tracker then sink tags without duplicates', () => {
    const result = resolveDefaults(tracker({ tags: ['x', 'y', 'x'] }), sink({ tags: ['z', 'y'] }));
    expect(result).toStrictEqual({ templateId: 'default', tags: ['x', 'y', 'z'] });
  });
});

describe('buildDraft', () => {
  it('builds a minimal draft from the default template', () => {
    expect(buildDraft(ticket(), null, null, DEFAULT_TEMPLATE, NOW)).toStrictEqual({
      title: 'ABC-123: Fix the thing',
      note: 'https://example.atlassian.net/browse/ABC-123',
      url: 'https://example.atlassian.net/browse/ABC-123',
      tags: [],
      flagged: false,
      origin: { source: 'jira', instance: 'example.atlassian.net', key: 'ABC-123', fetchedAt: '2026-03-04T00:00:00Z' },
    });
  });

  it('carries project, due date and priority level', () => {
    const draft = buildDraft(
      ticket({
        project: { key: 'ABC', name: 'Alphabet' },
        dueDate: '2026-04-01',
        priority: { label: 'Highest', level: 'high' },
      }),
      tracker({ project: 'Inbox', tags: ['work'] }),
      sink(),
      DEFAULT_TEMPLATE,
      NOW,
    );
    expect(draft).toStrictEqual({
      title: 'ABC-123: Fix the thing',
      note: 'https://example.atlassian.net/browse/ABC-123',
      url: 'https://example.atlassian.net/browse/ABC-123',
      tags: ['ABC', 'work'],
      project: 'Inbox',
      dueDate: '2026-04-01',
      priority: 'high',
      flagged: false,
      origin: { source: 'jira', instance: 'example.atlassian.net', key: 'ABC-123', fetchedAt: '2026-03-04T00:00:00Z' },
    });
  });

  it('renders title and note with the given time', () => {
    const draft = buildDraft(ticket(), null, null, template({ title: '{{today}}', note: '{{key}}' }), NOW);
    expect([draft.title, draft.note]).toStrictEqual(['2026-03-04', 'ABC-123']);
  });

  it('normalises and de-duplicates template and default tags', () => {
    const draft = buildDraft(
      ticket(),
      tracker({ tags: [' needs \t review ', '  '] }),
      sink({ tags: ['ABC-123', 'two words'] }),
      template({ tags: ['{{key}}', 'needs review', '{{project}}', 'two-words'] }),
      NOW,
    );
    expect(draft.tags).toStrictEqual(['ABC-123', 'needs-review', 'two-words']);
  });

  it('omits dueDate and priority when the template does not carry them', () => {
    const draft = buildDraft(
      ticket({ dueDate: '2026-04-01', priority: { label: 'High', level: 'high' } }),
      null,
      null,
      template({ carryDueDate: false, carryPriority: false }),
      NOW,
    );
    expect(draft).not.toHaveProperty('dueDate');
    expect(draft).not.toHaveProperty('priority');
  });

  it('ignores a priority with a label and no level', () => {
    const draft = buildDraft(ticket({ priority: { label: 'Whenever' } }), null, null, DEFAULT_TEMPLATE, NOW);
    expect(draft).not.toHaveProperty('priority');
  });
});

describe('buildDraft origin', () => {
  it('carries the ticket as the draft origin', () => {
    const draft = buildDraft(ticket({ fetchedAt: '2026-03-04T05:06:07Z' }), tracker(), sink(), DEFAULT_TEMPLATE, NOW);
    expect(draft.origin).toEqual({
      source: 'jira',
      instance: 'example.atlassian.net',
      key: 'ABC-123',
      fetchedAt: '2026-03-04T05:06:07Z',
    });
  });
});
