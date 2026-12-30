import {
  DEFAULT_TEMPLATE,
  type Detected,
  type SinkAccount,
  type TaskTemplate,
  type TrackerAccount,
} from '@t2tm/core';
import { describe, expect, it } from 'vitest';
import { deliveryNotice, pickDefaultSink, shouldRefresh, templateFor } from '../utils/page-flow';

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
