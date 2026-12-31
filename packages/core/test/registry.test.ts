import { describe, expect, it } from 'vitest';
import { fakeSink, fakeSource } from '../testing/fakes';
import type { TaskSink } from '../src/contracts/sink';
import type { TicketSource } from '../src/contracts/source';
import { detect } from '../src/engine/detect';
import { DuplicateIdError, Registry, UnknownIdError } from '../src/registry';

function source(id: string, matchHost: string, hosts: string[]): TicketSource {
  return {
    id,
    name: id,
    hosts,
    settings: [],
    capabilities: {
      api: false,
      dom: false,
      identity: false,
      dueDate: false,
      priority: false,
      description: false,
    },
    page: {
      detect: (url, instances) => {
        const { host } = new URL(url);
        if (host !== matchHost && !instances.includes(host)) return null;
        return { instance: host, key: id, url };
      },
      readPage: () => ({}),
    },
    connector: { fetchTicket: async () => ({}) },
  };
}

function sink(id: string): TaskSink {
  return {
    id,
    name: id,
    settings: [],
    capabilities: {
      note: false,
      url: false,
      dueDate: false,
      tags: false,
      project: false,
      flag: false,
      priority: false,
    },
    delivery: () => 'api',
    send: async () => ({ kind: 'created' }),
  };
}

const first = source('first', 'tickets.example', ['https://tickets.example/*', 'https://shared.example/*']);
const second = source('second', 'tickets.example', ['https://shared.example/*', 'https://other.example/*']);
const url = 'https://tickets.example/T-1';

describe('Registry', () => {
  it('lets the first registered source win an ambiguous URL', () => {
    const registry = new Registry().addSource(first).addSource(second);

    expect(registry.detect(url, {})).toEqual({
      source: first,
      detected: { instance: 'tickets.example', key: 'first', url },
    });
    expect(detect([second, first], url, {})?.source).toBe(second);
  });

  it('returns null for an unknown URL', () => {
    const registry = new Registry().addSource(first).addSource(second);

    expect(registry.detect('https://nowhere.example/', {})).toBeNull();
  });

  it('throws DuplicateIdError on a repeated source or sink id', () => {
    const registry = new Registry().addSource(first).addSink(sink('first'));

    expect(() => registry.addSource(first)).toThrow(DuplicateIdError);
    expect(() => registry.addSource(first)).toThrow(/source.*first/);
    expect(() => registry.addSink(sink('first'))).toThrow(DuplicateIdError);
    expect(() => registry.addSink(sink('first'))).toThrow(/sink.*first/);
  });

  it('looks up by id and throws UnknownIdError for an unregistered one', () => {
    const inbox = sink('inbox');
    const registry = new Registry().addSource(first).addSink(inbox);

    expect(registry.source('first')).toBe(first);
    expect(registry.sink('inbox')).toBe(inbox);
    expect(registry.sources()).toEqual([first]);
    expect(registry.sinks()).toEqual([inbox]);
    expect(() => registry.source('inbox')).toThrow(UnknownIdError);
    expect(() => registry.sink('first')).toThrow(UnknownIdError);
  });

  it('returns the de-duplicated union of host rules in registration order', () => {
    const registry = new Registry().addSource(first).addSource(second);

    expect(registry.hostRules()).toEqual([
      'https://tickets.example/*',
      'https://shared.example/*',
      'https://other.example/*',
    ]);
  });

  it('permissionRules adds sink hosts after source hosts, deduplicated', () => {
    const registry = new Registry()
      .addSource({ ...fakeSource, hosts: ['https://tickets.example/*', 'https://shared.example/*'] })
      .addSink({ ...fakeSink, id: 'api-sink', hosts: ['https://shared.example/*', 'https://api.tasks.example/*'] })
      .addSink(fakeSink);

    expect(registry.permissionRules()).toEqual([
      'https://tickets.example/*',
      'https://shared.example/*',
      'https://api.tasks.example/*',
    ]);
    expect(registry.hostRules()).toEqual(['https://tickets.example/*', 'https://shared.example/*']);
  });

  it('skips a source whose detect throws', () => {
    const broken = source('broken', 'tickets.example', []);
    broken.page.detect = () => {
      throw new Error('boom');
    };
    const registry = new Registry().addSource(broken).addSource(second);

    expect(registry.detect(url, {})?.source).toBe(second);
  });

  it('does not pass the instances of one source to another', () => {
    const registry = new Registry()
      .addSource(source('a', 'a.example', []))
      .addSource(source('b', 'b.example', []));

    const match = registry.detect('https://self.hosted/T-1', { b: ['self.hosted'] });

    expect(match?.source.id).toBe('b');
  });
});
