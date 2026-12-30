import {
  defineHandler,
  UnhandledMessageError,
  type Detected,
  type Msg,
  type SinkAccount,
  type TaskDraft,
  type Ticket,
  type TrackerAccount,
} from '@t2tm/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createHandlers, type HandlerDeps } from '../utils/handlers';
import { registry } from '../utils/registry';
import { prefs, sinkAccounts, trackerAccounts } from '../utils/storage';

const NOW = new Date('2026-12-30T12:00:00.000Z');
const source = registry.source('jira');
const instance = 'acme.atlassian.net';
const detected: Detected = { instance, key: 'ACME-12', url: `https://${instance}/browse/ACME-12` };

const issue = { key: 'ACME-12', fields: { summary: 'Fix login' } };
const myself = { accountId: 'abc', displayName: 'Demo User', emailAddress: 'demo@example.com' };
const identity = { name: 'Demo User', email: 'demo@example.com', externalId: 'abc' };

const respond = (body: unknown): typeof fetch => async () => new Response(JSON.stringify(body));
const offline: typeof fetch = async () => Promise.reject(new Error('offline'));

const sinkAccount: SinkAccount = {
  id: 'snk_1',
  sinkId: 'omnifocus',
  label: 'Local',
  credentials: {},
  settings: { channel: 'url' },
  defaults: {},
  createdAt: NOW.toISOString(),
};

const trackerAccount: TrackerAccount = {
  id: 'trk_1',
  sourceId: 'jira',
  instance,
  label: 'Work',
  credentials: {},
  settings: {},
  defaults: {},
  discoveredAt: '2026-01-01T00:00:00.000Z',
};

const ticket: Ticket = {
  source: 'jira',
  instance,
  key: 'ACME-12',
  title: 'Fix login',
  url: detected.url,
  labels: [],
  fidelity: 'api',
  fetchedAt: NOW.toISOString(),
};

const draft: TaskDraft = { title: 'Fix login', note: '', url: detected.url, tags: [], flagged: false };

function setup(overrides: Partial<HandlerDeps> = {}) {
  const deps = {
    registry,
    fetch: respond({}),
    openOptionsPage: vi.fn(async () => {}),
    now: () => NOW,
    ...overrides,
  };
  return { deps, handle: defineHandler(createHandlers(deps)) };
}

beforeEach(() => fakeBrowser.reset());

describe('ticket:resolve', () => {
  const resolve = (fetchStub: typeof fetch, page: Partial<Ticket>) =>
    setup({ fetch: fetchStub }).handle({ type: 'ticket:resolve', sourceId: 'jira', detected, page });

  it('takes the title from the API', async () => {
    await expect(resolve(respond(issue), { title: 'From the page' })).resolves.toMatchObject({
      title: 'Fix login',
      fidelity: 'api',
      key: 'ACME-12',
      fetchedAt: NOW.toISOString(),
    });
  });

  it('falls back to the page when the request fails', async () => {
    await expect(resolve(offline, { title: 'From the page' })).resolves.toMatchObject({
      title: 'From the page',
      fidelity: 'dom',
    });
  });

  it('falls back to the url when the page gave nothing', async () => {
    await expect(resolve(offline, {})).resolves.toMatchObject({ title: 'ACME-12', fidelity: 'url' });
  });
});

describe('account:ensure', () => {
  const msg: Msg = { type: 'account:ensure', sourceId: 'jira', instance };

  it('creates an identified account once', async () => {
    const { handle } = setup({ fetch: respond(myself) });

    const first = await handle(msg);
    const second = await handle(msg);

    expect(first).toEqual({
      discovered: true,
      account: {
        id: expect.stringMatching(/^trk_/),
        sourceId: 'jira',
        instance,
        label: `${source.name} · ${instance}`,
        identity,
        credentials: {},
        settings: {},
        defaults: {},
        discoveredAt: NOW.toISOString(),
        lastSeenAt: NOW.toISOString(),
      },
    });
    expect(second).toEqual({ ...(first as object), discovered: false });
    expect(await trackerAccounts.getValue()).toHaveLength(1);
  });

  it('fills the identity of a known account that has none', async () => {
    await trackerAccounts.setValue([trackerAccount]);

    const reply = await setup({ fetch: respond(myself) }).handle(msg);

    const updated = { ...trackerAccount, identity, lastSeenAt: NOW.toISOString() };
    expect(reply).toEqual({ account: updated, discovered: false });
    expect(await trackerAccounts.getValue()).toEqual([updated]);
  });

  it('picks the account of the signed-in user among several', async () => {
    const other = { ...trackerAccount, id: 'trk_2', identity: { name: 'Other', externalId: 'zzz' } };
    const mine = { ...trackerAccount, id: 'trk_3', identity };
    await trackerAccounts.setValue([other, mine]);

    await expect(setup({ fetch: respond(myself) }).handle(msg)).resolves.toMatchObject({
      account: { id: 'trk_3' },
      discovered: false,
    });
    expect(await trackerAccounts.getValue()).toHaveLength(2);
  });

  it('creates a second account for another user on the same instance', async () => {
    const other = { ...trackerAccount, identity: { name: 'Other', externalId: 'zzz' } };
    await trackerAccounts.setValue([other]);

    await expect(setup({ fetch: respond(myself) }).handle(msg)).resolves.toMatchObject({
      discovered: true,
    });
    expect(await trackerAccounts.getValue()).toHaveLength(2);
  });

  it('keeps the identified account when the user can no longer be identified', async () => {
    await trackerAccounts.setValue([{ ...trackerAccount, identity }]);
    const forbidden: typeof fetch = async () => new Response('{}', { status: 403 });

    const reply = await setup({ fetch: forbidden }).handle(msg);

    const updated = { ...trackerAccount, identity, lastSeenAt: NOW.toISOString() };
    expect(reply).toEqual({ account: updated, discovered: false });
    expect(await trackerAccounts.getValue()).toEqual([updated]);
  });

  it('reuses the most recently seen account for an unidentified user', async () => {
    const account = (id: string, discoveredAt: string, lastSeenAt?: string): TrackerAccount => ({
      ...trackerAccount,
      id,
      identity: { name: id, externalId: id },
      discoveredAt,
      lastSeenAt,
    });
    await trackerAccounts.setValue([
      account('never', '2026-05-01T00:00:00.000Z'),
      account('older', '2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z'),
      account('recent', '2026-01-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z'),
      account('newest', '2026-02-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z'),
    ]);

    await expect(setup({ fetch: offline }).handle(msg)).resolves.toMatchObject({
      account: { id: 'newest' },
      discovered: false,
    });
    expect(await trackerAccounts.getValue()).toHaveLength(4);
  });

  it('creates and reuses an account when the user cannot be identified', async () => {
    const { handle } = setup({ fetch: offline });

    await expect(handle(msg)).resolves.toMatchObject({ discovered: true });
    await expect(handle(msg)).resolves.toMatchObject({ discovered: false });
    const stored = await trackerAccounts.getValue();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.identity).toBeUndefined();
  });
});

describe('task:send', () => {
  const send = (sinkAccountId: string) =>
    setup().handle({ type: 'task:send', ticket, draft, sinkAccountId });

  it('delivers through the account and remembers it', async () => {
    await sinkAccounts.setValue([sinkAccount]);

    await expect(send('snk_1')).resolves.toEqual({
      kind: 'open-url',
      url: expect.stringMatching(/^omnifocus:\/\/\/add\?/),
    });
    expect(await prefs.getValue()).toEqual({ lastSinkAccountId: 'snk_1' });
  });

  it('keeps the remembered account when delivery fails', async () => {
    await sinkAccounts.setValue([{ ...sinkAccount, settings: { channel: 'maildrop' } }]);
    await prefs.setValue({ lastSinkAccountId: 'snk_0' });

    await expect(send('snk_1')).resolves.toMatchObject({ kind: 'error' });
    expect(await prefs.getValue()).toEqual({ lastSinkAccountId: 'snk_0' });
  });

  it('reports an unknown account', async () => {
    await expect(send('snk_gone')).resolves.toEqual({
      kind: 'error',
      message: 'That task app account no longer exists.',
      retryable: false,
    });
  });
});

describe('sink:verify', () => {
  const verify = (sinkAccountId: string) => setup().handle({ type: 'sink:verify', sinkAccountId });

  it('passes a sink with nothing to verify', async () => {
    await sinkAccounts.setValue([sinkAccount]);

    await expect(verify('snk_1')).resolves.toEqual({
      ok: true,
      message: 'Nothing to verify for this app.',
    });
  });

  it('reports an unknown account', async () => {
    await expect(verify('snk_gone')).resolves.toEqual({ ok: false, message: 'Account not found.' });
  });
});

describe('other messages', () => {
  it('opens the options page', async () => {
    const { deps, handle } = setup();

    await expect(handle({ type: 'settings:open' })).resolves.toEqual({ ok: true });
    expect(deps.openOptionsPage).toHaveBeenCalledOnce();
  });

  it('leaves page messages unhandled', async () => {
    await expect(setup().handle({ type: 'page:state' })).rejects.toBeInstanceOf(
      UnhandledMessageError,
    );
  });
});
