import type { TaskSink } from '../src/contracts/sink';
import type { Detected, TicketSource } from '../src/contracts/source';
import type { SinkAccount } from '../src/domain/account';
import type { SinkFixtures } from './sink-contract';
import type { SourceFixtures } from './source-contract';

const TICKET_URL = /^https:\/\/fake\.test\/t\/([A-Z]+-\d+)/;

export const fakeSource: TicketSource = {
  id: 'fake',
  name: 'Fake Tracker',
  hosts: ['https://fake.test/*'],
  settings: [{ key: 'token', label: 'API token', kind: 'secret' }],
  capabilities: { api: true, dom: true, identity: false, dueDate: false, priority: false, description: false },
  page: {
    detect(url) {
      const key = TICKET_URL.exec(url)?.[1];
      return key ? { instance: 'fake.test', key, url } : null;
    },
    readPage(_detected, doc) {
      const title = doc.querySelector('h1')?.textContent?.trim();
      return { ...(title !== undefined && { title }) };
    },
  },
  connector: {
    async fetchTicket(detected, ctx) {
      const res = await ctx.fetch(`https://fake.test/api/${detected.key}`);
      const body = (await res.json()) as { title?: string; status?: string };
      return {
        ...(body.title !== undefined && { title: body.title }),
        ...(body.status !== undefined && { status: body.status }),
      };
    },
  },
};

export const fakeSink: TaskSink = {
  id: 'fake-sink',
  name: 'Fake Tasks',
  settings: [
    {
      key: 'channel',
      label: 'Channel',
      kind: 'select',
      options: [
        { value: 'api', label: 'API' },
        { value: 'url', label: 'URL scheme' },
      ],
    },
    { key: 'token', label: 'Token', kind: 'secret' },
  ],
  capabilities: {
    note: { maxLength: 2000 },
    url: 'in-note',
    dueDate: { time: false },
    tags: { shape: 'single', separator: ', ' },
    project: { shape: 'free-text' },
    flag: true,
    priority: false,
  },
  delivery: (account) => (account.settings.channel === 'url' ? 'url-scheme' : 'api'),
  async send(draft, account) {
    return account.settings.channel === 'url'
      ? { kind: 'open-url', url: `fake://add?title=${encodeURIComponent(draft.title)}` }
      : { kind: 'created', id: 'fake-1' };
  },
  async verify() {
    return { ok: true, message: 'fake ok' };
  },
};

const detected: Detected = { instance: 'fake.test', key: 'ABC-1', url: 'https://fake.test/t/ABC-1' };

export const fakeSourceFixtures: SourceFixtures = {
  detect: [
    { url: detected.url, expect: detected },
    { url: 'https://other.test/t/ABC-1', expect: null },
    { url: 'https://fake.test/settings', expect: null },
  ],
  page: { html: '<h1> Fix login </h1>', detected, expect: { title: 'Fix login' } },
  api: {
    response: { title: 'Fix login', status: 'Open' },
    detected,
    expect: { title: 'Fix login', status: 'Open' },
  },
  accounts: [
    {
      id: 'fake-tracker',
      sourceId: 'fake',
      instance: 'fake.test',
      label: 'Fake tracker',
      credentials: {},
      settings: {},
      defaults: {},
      discoveredAt: '2026-12-30T00:00:00.000Z',
    },
  ],
};

function fakeAccount(channel: 'api' | 'url'): SinkAccount {
  return {
    id: `fake-${channel}`,
    sinkId: 'fake-sink',
    label: `Fake (${channel})`,
    credentials: {},
    settings: { channel },
    defaults: {},
    createdAt: '2026-12-30T00:00:00.000Z',
  };
}

export const fakeSinkFixtures: SinkFixtures = { accounts: [fakeAccount('api'), fakeAccount('url')] };
