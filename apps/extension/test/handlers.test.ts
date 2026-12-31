import {
  defineHandler,
  UnhandledMessageError,
  type CredentialRef,
  type Detected,
  type Msg,
  type SinkAccount,
  type TaskDraft,
  type Ticket,
  type TrackerAccount,
} from '@t2tm/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { credentials, LocalCredentialStore } from '../utils/credentials';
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
    credentials: new LocalCredentialStore(),
    ...overrides,
  };
  return { deps, handle: defineHandler(createHandlers(deps)) };
}

beforeEach(() => fakeBrowser.reset());

describe('ticket:resolve', () => {
  const resolve = (fetchStub: typeof fetch, page: Partial<Ticket>) =>
    setup({ fetch: fetchStub }).handle({ type: 'ticket:resolve', sourceId: 'jira', detected, page });

  /** The header sent when an older and a newer account both have a token. */
  async function authorizationFor(host: string) {
    const store = new LocalCredentialStore();
    const account = async (id: string, email: string, token: string, lastSeenAt: string) => ({
      ...trackerAccount,
      id,
      settings: { email },
      credentials: { apiToken: await store.set(token) },
      lastSeenAt,
    });
    await trackerAccounts.setValue([
      await account('trk_1', 'older@x', 'oldtok', '2026-02-01T00:00:00.000Z'),
      await account('trk_2', 'newer@x', 'newtok', '2026-03-01T00:00:00.000Z'),
    ]);
    const fetchStub = vi.fn<typeof fetch>(respond(issue));

    await setup({ fetch: fetchStub }).handle({
      type: 'ticket:resolve',
      sourceId: 'jira',
      detected: { ...detected, instance: host },
      page: {},
    });

    return new Headers(fetchStub.mock.calls[0]?.[1]?.headers).get('Authorization');
  }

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

  it('uses the most recently seen account on the instance', async () => {
    await expect(authorizationFor(instance)).resolves.toBe(`Basic ${btoa('newer@x:newtok')}`);
  });

  it('matches the account when the detected host is uppercase', async () => {
    await expect(authorizationFor('ACME.atlassian.net')).resolves.toBe(
      `Basic ${btoa('newer@x:newtok')}`,
    );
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

  it('treats instance hosts case-insensitively', async () => {
    const { handle } = setup({ fetch: respond(myself) });

    await handle({ type: 'account:ensure', sourceId: 'jira', instance: 'ACME.atlassian.net' });
    await expect(handle(msg)).resolves.toMatchObject({ discovered: false, account: { instance } });

    expect(await trackerAccounts.getValue()).toHaveLength(1);
  });

  it('produces one account from concurrent calls', async () => {
    const { handle } = setup({ fetch: respond(myself) });

    const replies = await Promise.all([handle(msg), handle(msg)]);

    expect(replies).toMatchObject([{ discovered: true }, { discovered: false }]);

    expect(await trackerAccounts.getValue()).toHaveLength(1);
  });

  it('does not hold the lock while identifying', async () => {
    let answer!: (res: Response) => void;
    const slow = new Promise<Response>((done) => (answer = done));
    const { handle } = setup({ fetch: () => slow });
    const other = { ...trackerAccount, id: 'trk_2', instance: 'other.atlassian.net' };

    const ensure = handle(msg);
    await handle({ type: 'account:upsert', kind: 'tracker', account: other });
    expect(await trackerAccounts.getValue()).toEqual([other]);

    answer(new Response(JSON.stringify(myself)));
    await expect(ensure).resolves.toMatchObject({ discovered: true, account: { identity } });
    const onInstance = (await trackerAccounts.getValue()).filter((a) => a.instance === instance);
    expect(onInstance).toMatchObject([{ identity }]);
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

  it('identifies with the token stored on the account', async () => {
    const ref = await new LocalCredentialStore().set('github_pat_x');
    const github: TrackerAccount = {
      ...trackerAccount,
      sourceId: 'github',
      instance: 'github.com',
      credentials: { token: ref },
    };
    await trackerAccounts.setValue([github]);
    const user = { id: 1, login: 'octocat', avatar_url: 'https://x.test/a.png' };
    const fetchStub = vi.fn<typeof fetch>(respond(user));

    const reply = await setup({ fetch: fetchStub }).handle({
      type: 'account:ensure',
      sourceId: 'github',
      instance: 'github.com',
    });

    expect(fetchStub.mock.calls[0]?.[0]).toBe('https://api.github.com/user');
    expect(new Headers(fetchStub.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe(
      'Bearer github_pat_x',
    );
    expect(reply).toEqual({
      discovered: false,
      account: {
        ...github,
        identity: { name: 'octocat', externalId: '1', avatarUrl: user.avatar_url },
        lastSeenAt: NOW.toISOString(),
      },
    });
  });

  it('prefers the browser session over a stored token', async () => {
    const apiToken = await new LocalCredentialStore().set('tok');
    const other = {
      ...trackerAccount,
      identity: { name: 'Other', externalId: 'zzz' },
      settings: { email: 'other@x' },
      credentials: { apiToken },
    };
    await trackerAccounts.setValue([other]);
    const fetchStub = vi.fn<typeof fetch>(respond(myself));

    await expect(setup({ fetch: fetchStub }).handle(msg)).resolves.toMatchObject({
      discovered: true,
      account: { identity },
    });
    expect(fetchStub).toHaveBeenCalledOnce();
    expect(new Headers(fetchStub.mock.calls[0]?.[1]?.headers).has('Authorization')).toBe(false);
  });

  it('keeps the account whose token names another user', async () => {
    const token = await new LocalCredentialStore().set('github_pat_b');
    const github: TrackerAccount = {
      ...trackerAccount,
      sourceId: 'github',
      instance: 'github.com',
      identity: { name: 'a', externalId: '1' },
      credentials: { token },
    };
    await trackerAccounts.setValue([github]);

    const reply = await setup({ fetch: respond({ id: 2, login: 'b' }) }).handle({
      type: 'account:ensure',
      sourceId: 'github',
      instance: 'github.com',
    });

    const updated = {
      ...github,
      identity: { name: 'b', externalId: '2' },
      lastSeenAt: NOW.toISOString(),
    };
    expect(reply).toEqual({ account: updated, discovered: false });
    expect(await trackerAccounts.getValue()).toEqual([updated]);
  });

  it('identifies with the stored API token when the session is signed out', async () => {
    const apiToken = await new LocalCredentialStore().set('tok');
    const account = { ...trackerAccount, settings: { email: 'demo@x' }, credentials: { apiToken } };
    await trackerAccounts.setValue([account]);
    const fetchStub = vi.fn<typeof fetch>(async (_url, init) =>
      new Headers(init?.headers).has('Authorization')
        ? new Response(JSON.stringify(myself))
        : new Response('{}', { status: 401 }),
    );

    await expect(setup({ fetch: fetchStub }).handle(msg)).resolves.toEqual({
      account: { ...account, identity, lastSeenAt: NOW.toISOString() },
      discovered: false,
    });
    expect(fetchStub).toHaveBeenCalledTimes(2);
  });

  it('does not ask twice for an account with no credentials', async () => {
    await trackerAccounts.setValue([trackerAccount]);
    const fetchStub = vi.fn<typeof fetch>(async () => new Response('{}', { status: 401 }));

    await setup({ fetch: fetchStub }).handle(msg);

    expect(fetchStub).toHaveBeenCalledOnce();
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

describe('account:secret', () => {
  const secret = (value: string | null, accountId = 'trk_1'): Msg => ({
    type: 'account:secret',
    kind: 'tracker',
    accountId,
    fieldKey: 'apiToken',
    value,
  });
  const stored = async () => (await trackerAccounts.getValue())[0]!;

  beforeEach(() => trackerAccounts.setValue([trackerAccount]));

  it('stores a ref on the account and the value in credentials', async () => {
    await expect(setup().handle(secret('tok'))).resolves.toEqual({ ok: true });

    const { credentials: refs, settings } = await stored();
    expect(refs.apiToken).toMatch(/^cred_/);
    expect(await credentials.getValue()).toEqual({ [refs.apiToken!]: 'tok' });
    expect(settings).toEqual({});
  });

  it('replaces: the old ref is gone and the new one is saved', async () => {
    const { handle } = setup();
    await handle(secret('old'));
    const oldRef = (await stored()).credentials.apiToken!;

    await handle(secret('new'));

    const newRef = (await stored()).credentials.apiToken!;
    expect(newRef).not.toBe(oldRef);
    expect(await credentials.getValue()).toEqual({ [newRef]: 'new' });
  });

  it('with null clears the field and deletes the ref', async () => {
    const { handle } = setup();
    await handle(secret('tok'));

    await handle(secret(null));

    expect((await stored()).credentials).toEqual({});
    expect(await credentials.getValue()).toEqual({});
  });

  it('stores a secret on a sink account', async () => {
    await sinkAccounts.setValue([sinkAccount]);

    await setup().handle({
      type: 'account:secret',
      kind: 'sink',
      accountId: 'snk_1',
      fieldKey: 'token',
      value: 'tok',
    });

    const ref = (await sinkAccounts.getValue())[0]!.credentials.token!;
    expect(await credentials.getValue()).toEqual({ [ref]: 'tok' });
  });

  it('keeps the old secret and drops the new one when the account write fails', async () => {
    const { handle } = setup();
    await handle(secret('old'));
    const oldRef = (await stored()).credentials.apiToken!;
    const write = vi.spyOn(trackerAccounts, 'setValue').mockRejectedValueOnce(new Error('quota'));

    await expect(handle(secret('new'))).rejects.toThrow('quota');
    write.mockRestore();

    expect((await stored()).credentials).toEqual({ apiToken: oldRef });
    expect(await credentials.getValue()).toEqual({ [oldRef]: 'old' });
  });

  it('throws on a missing account and stores nothing', async () => {
    await expect(setup().handle(secret('tok', 'trk_gone'))).rejects.toThrow('Account not found.');
    expect(await credentials.getValue()).toEqual({});
  });
});

describe('account:upsert', () => {
  const ref = 'cred_kept' as CredentialRef;

  it('replaces a record and keeps the stored credentials', async () => {
    await trackerAccounts.setValue([{ ...trackerAccount, credentials: { apiToken: ref } }]);

    await expect(
      setup().handle({
        type: 'account:upsert',
        kind: 'tracker',
        account: { ...trackerAccount, label: 'Renamed' },
      }),
    ).resolves.toEqual({ ok: true });

    expect(await trackerAccounts.getValue()).toEqual([
      { ...trackerAccount, label: 'Renamed', credentials: { apiToken: ref } },
    ]);
  });

  it('keeps what only discovery writes on a tracker', async () => {
    const seen = { ...trackerAccount, identity, lastSeenAt: NOW.toISOString() };
    await trackerAccounts.setValue([seen]);

    await setup().handle({
      type: 'account:upsert',
      kind: 'tracker',
      account: { ...trackerAccount, label: 'Renamed', discoveredAt: NOW.toISOString() },
    });

    expect(await trackerAccounts.getValue()).toEqual([{ ...seen, label: 'Renamed' }]);
  });

  it('appends a new record, ignoring incoming refs and lowercasing the instance', async () => {
    await trackerAccounts.setValue([trackerAccount]);
    const added = { ...trackerAccount, id: 'trk_2' };

    await setup().handle({
      type: 'account:upsert',
      kind: 'tracker',
      account: { ...added, instance: 'ACME.atlassian.net', credentials: { apiToken: ref } },
    });

    expect(await trackerAccounts.getValue()).toEqual([trackerAccount, added]);
  });

  it('appends a new sink record', async () => {
    await setup().handle({ type: 'account:upsert', kind: 'sink', account: sinkAccount });

    expect(await sinkAccounts.getValue()).toEqual([sinkAccount]);
  });
});

describe('account:remove', () => {
  it('deletes the record and its credentials', async () => {
    const store = new LocalCredentialStore();
    const ref = await store.set('tok');
    const kept = await store.set('other');
    const other = { ...trackerAccount, id: 'trk_2', credentials: { apiToken: kept } };
    await trackerAccounts.setValue([{ ...trackerAccount, credentials: { apiToken: ref } }, other]);
    await prefs.setValue({ lastSinkAccountId: 'snk_1' });

    await expect(
      setup().handle({ type: 'account:remove', kind: 'tracker', accountId: 'trk_1' }),
    ).resolves.toEqual({ ok: true });

    expect(await trackerAccounts.getValue()).toEqual([other]);
    expect(await credentials.getValue()).toEqual({ [kept]: 'other' });
    expect(await prefs.getValue()).toEqual({ lastSinkAccountId: 'snk_1' });
  });

  it('clears the last-used sink when that sink is removed', async () => {
    await sinkAccounts.setValue([sinkAccount]);
    await prefs.setValue({ lastSinkAccountId: 'snk_1' });

    await setup().handle({ type: 'account:remove', kind: 'sink', accountId: 'snk_1' });

    expect(await sinkAccounts.getValue()).toEqual([]);
    expect(await prefs.getValue()).toEqual({});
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
