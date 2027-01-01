import {
  buildDraft,
  DEFAULT_TEMPLATE,
  type Detected,
  type SinkAccount,
  type TaskTemplate,
  type TrackerAccount,
} from '@t2tm/core';
import { describe, expect, it } from 'vitest';
import { SAMPLE_TICKET } from '../utils/account-form';
import {
  deliveryNotice,
  draftKey,
  pickDefaultSink,
  safeBuildDraft,
  shouldRefresh,
  templateFor,
  templateParses,
  sameTemplateContent,
  templateSavable,
} from '../utils/page-flow';

function sink(id: string, defaults: SinkAccount['defaults'] = {}): SinkAccount {
  return {
    id,
    sinkId: 'fake',
    label: id,
    credentials: {},
    settings: {},
    defaults,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function tracker(defaults: TrackerAccount['defaults'] = {}): TrackerAccount {
  return {
    id: 'trk',
    sourceId: 'fake',
    instance: 'example.test',
    label: 'Example',
    credentials: {},
    settings: {},
    defaults,
    discoveredAt: '2026-01-01T00:00:00.000Z',
  };
}

function template(id: string): TaskTemplate {
  return { ...DEFAULT_TEMPLATE, id };
}

describe('pickDefaultSink', () => {
  const sinks = [sink('first'), sink('last'), sink('preferred')];

  it('prefers the tracker default over the last used', () => {
    const picked = pickDefaultSink(sinks, tracker({ sinkAccountId: 'preferred' }), {
      lastSinkAccountId: 'last',
    });
    expect(picked?.id).toBe('preferred');
  });

  it('prefers the last used over the first', () => {
    expect(pickDefaultSink(sinks, tracker(), { lastSinkAccountId: 'last' })?.id).toBe('last');
  });

  it('skips ids that no longer exist', () => {
    const picked = pickDefaultSink(sinks, tracker({ sinkAccountId: 'gone' }), {
      lastSinkAccountId: 'also-gone',
    });
    expect(picked?.id).toBe('first');
  });

  it('returns null without sinks', () => {
    expect(pickDefaultSink([], null, {})).toBeNull();
  });
});

describe('templateFor', () => {
  const templates = [template('other'), template('default'), template('trk'), template('snk')];

  it("picks the tracker's template", () => {
    const picked = templateFor(templates, tracker({ templateId: 'trk' }), sink('s', { templateId: 'snk' }));
    expect(picked.id).toBe('trk');
  });

  it("else picks the sink's template", () => {
    expect(templateFor(templates, tracker(), sink('s', { templateId: 'snk' })).id).toBe('snk');
  });

  it("else picks 'default'", () => {
    expect(templateFor(templates, null, null).id).toBe('default');
  });

  it('falls back to the default template when the chosen one is gone', () => {
    expect(templateFor(templates, tracker({ templateId: 'gone' }), null).id).toBe('default');
  });

  it('else takes the first template', () => {
    expect(templateFor([template('only')], null, null).id).toBe('only');
  });

  it('uses the built-in template when there are none', () => {
    expect(templateFor([], null, null)).toBe(DEFAULT_TEMPLATE);
  });
});

describe('shouldRefresh', () => {
  const d: Detected = { instance: 'example.test', key: 'A-1', url: 'https://example.test/A-1' };

  it('is true when a ticket appears', () => {
    expect(shouldRefresh(null, d)).toBe(true);
  });

  it('is true when the ticket changes', () => {
    expect(shouldRefresh(d, { ...d, url: 'https://example.test/A-2' })).toBe(true);
  });

  it('is false for the same ticket', () => {
    expect(shouldRefresh(d, d)).toBe(false);
  });

  it('is false without a ticket', () => {
    expect(shouldRefresh(d, null)).toBe(false);
  });
});

describe('deliveryNotice', () => {
  it('confirms an API delivery', () => {
    expect(deliveryNotice('api', 'Work')).toBe('Created in Work.');
  });

  it('does not claim a URL scheme delivery succeeded', () => {
    expect(deliveryNotice('url-scheme', 'Work')).toBe(
      'Handed to Work. Delivery cannot be confirmed from here.',
    );
  });

  it('asks the user to finish a mail delivery', () => {
    expect(deliveryNotice('mail', 'Work')).toBe(
      'Opened your mail app for Work. Send the message to finish.',
    );
  });
});

describe('safeBuildDraft', () => {
  const now = new Date('2026-12-30T00:00:00.000Z');

  it('builds from the stored template without a notice when it parses', () => {
    const stored = { ...template('mine'), title: 'Do {{key}}' };
    const built = safeBuildDraft(SAMPLE_TICKET, null, null, stored, now);
    expect(built.draft.title).toBe('Do ABC-123');
    expect(built.fallbackNotice).toBeUndefined();
  });

  it.each([
    ['an unclosed section in the note', { note: '{{#status}}' }],
    ['a stray closer in the title', { title: '{{/status}}' }],
    ['an unclosed section in a tag', { tags: ['{{^project}}'] }],
  ])('falls back to the default template and says so for %s', (_, broken) => {
    const stored = { ...template('mine'), name: 'Mine', ...broken };
    const built = safeBuildDraft(SAMPLE_TICKET, null, null, stored, now);
    expect(built.draft).toEqual(buildDraft(SAMPLE_TICKET, null, null, DEFAULT_TEMPLATE, now));
    expect(built.fallbackNotice).toContain('"Mine"');
  });

  it('rethrows what is not a template error', () => {
    const stored = { ...template('mine'), tags: null as unknown as string[] };
    expect(() => safeBuildDraft(SAMPLE_TICKET, null, null, stored, now)).toThrow(TypeError);
  });
});

describe('templateParses', () => {
  it('accepts the default template', () => {
    expect(templateParses(DEFAULT_TEMPLATE)).toBe(true);
  });

  it.each([{ title: '{{#a}}' }, { note: '{{/a}}' }, { tags: ['ok', '{{#a}}'] }])(
    'rejects a broken section tag (%o)',
    (broken) => {
      expect(templateParses({ ...DEFAULT_TEMPLATE, ...broken })).toBe(false);
    },
  );
});

describe('templateSavable', () => {
  it('refuses a blank name', () => {
    expect(templateSavable({ ...DEFAULT_TEMPLATE, name: ' ' })).toEqual({
      ok: false,
      reason: 'Name is empty.',
    });
  });

  it('refuses an unclosed section', () => {
    expect(templateSavable({ ...DEFAULT_TEMPLATE, note: '{{#x}}' })).toEqual({
      ok: false,
      reason: 'Template does not parse.',
    });
  });

  it('accepts the default', () => {
    expect(templateSavable(DEFAULT_TEMPLATE)).toEqual({ ok: true });
  });
});

describe('sameTemplateContent', () => {
  it('ignores the id', () => {
    expect(sameTemplateContent(DEFAULT_TEMPLATE, { ...DEFAULT_TEMPLATE, id: 'other' })).toBe(true);
  });

  it('is false when one field differs', () => {
    expect(sameTemplateContent(DEFAULT_TEMPLATE, { ...DEFAULT_TEMPLATE, tags: [] })).toBe(false);
  });
});

describe('draftKey', () => {
  const draft = buildDraft(SAMPLE_TICKET, null, null, DEFAULT_TEMPLATE);
  const origin = draft.origin!;

  it('is the same when only the fetch time of the ticket differs', () => {
    const later = { ...draft, origin: { ...origin, fetchedAt: '2027-01-02T00:00:00.000Z' } };
    expect(draftKey('s', later)).toBe(draftKey('s', draft));
  });

  it('differs between tickets', () => {
    expect(draftKey('s', { ...draft, url: `${draft.url}-2` })).not.toBe(draftKey('s', draft));
  });

  it('differs between task apps', () => {
    expect(draftKey('other', draft)).not.toBe(draftKey('s', draft));
  });
});
