// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Detected, TicketSource } from '../../src/contracts/source';
import type { Ticket } from '../../src/domain/ticket';
import { mergeLayers, safeReadPage, ticketFromDetected } from '../../src/engine/merge';

const detected: Detected = {
  instance: 'tickets.example',
  key: 'T-1',
  url: 'https://tickets.example/T-1',
};
const now = new Date('2026-01-02T03:04:05.000Z');
const url = ticketFromDetected('demo', detected, now);

function source(readPage: TicketSource['page']['readPage']): TicketSource {
  return {
    id: 'demo',
    name: 'Demo',
    hosts: [],
    settings: [],
    capabilities: {
      api: false,
      dom: true,
      identity: false,
      dueDate: false,
      priority: false,
      description: false,
    },
    page: { detect: () => detected, readPage },
    connector: { fetchTicket: async () => ({}) },
  };
}

describe('ticketFromDetected', () => {
  it('builds the url layer with no optional keys', () => {
    expect(url).toStrictEqual({
      source: 'demo',
      instance: 'tickets.example',
      key: 'T-1',
      title: 'T-1',
      url: 'https://tickets.example/T-1',
      labels: [],
      fidelity: 'url',
      fetchedAt: '2026-01-02T03:04:05.000Z',
    });
  });
});

describe('mergeLayers', () => {
  it('keeps url fidelity with only the url layer', () => {
    expect(mergeLayers({ url })).toStrictEqual(url);
  });

  it('raises fidelity to dom when the dom layer has a title', () => {
    expect(mergeLayers({ url, dom: { title: 'From DOM' } })).toStrictEqual({
      ...url,
      title: 'From DOM',
      fidelity: 'dom',
    });
  });

  it('raises fidelity to api when the api layer has a title', () => {
    const merged = mergeLayers({
      url,
      dom: { title: 'From DOM', status: 'Open' },
      api: { title: 'From API' },
    });

    expect(merged).toStrictEqual({ ...url, title: 'From API', status: 'Open', fidelity: 'api' });
  });

  it('keeps dom fidelity when the api layer has no title but takes its status', () => {
    const merged = mergeLayers({
      url,
      dom: { title: 'From DOM', status: 'Open' },
      api: { status: 'Done' },
    });

    expect(merged).toStrictEqual({ ...url, title: 'From DOM', status: 'Done', fidelity: 'dom' });
  });

  it('lets an empty api value beat the dom value', () => {
    const merged = mergeLayers({
      url,
      dom: { labels: ['bug'], description: 'From DOM' },
      api: { labels: [], description: '' },
    });

    expect(merged.labels).toEqual([]);
    expect(merged.description).toBe('');
  });

  it('lets a dom value survive an undefined api field', () => {
    const merged = mergeLayers({ url, dom: { status: 'Open' }, api: { status: undefined } });

    expect(merged.status).toBe('Open');
  });

  it('ignores fidelity and fetchedAt from upper layers', () => {
    const upper: Partial<Ticket> = { fidelity: 'api', fetchedAt: '1999-01-01T00:00:00.000Z' };

    expect(mergeLayers({ url, dom: upper, api: upper })).toStrictEqual(url);
  });

  it('does not leak fields that are not on Ticket', () => {
    const dom = { title: 'From DOM', foo: 'dom' };
    const api = { status: 'Done', foo: 'api' };

    expect(mergeLayers({ url, dom, api })).not.toHaveProperty('foo');
  });

  it('does not mutate the url layer', () => {
    const before = structuredClone(url);

    mergeLayers({ url, api: { title: 'From API' } });

    expect(url).toStrictEqual(before);
  });
});

describe('safeReadPage', () => {
  const doc = document.implementation.createHTMLDocument();

  it('returns what readPage returns', () => {
    const working = source(() => ({ title: 'From DOM' }));

    expect(safeReadPage(working, detected, doc)).toEqual({ title: 'From DOM' });
  });

  it('returns {} when readPage throws', () => {
    const broken = source(() => {
      throw new Error('selector gone');
    });

    expect(safeReadPage(broken, detected, doc)).toEqual({});
  });
});
