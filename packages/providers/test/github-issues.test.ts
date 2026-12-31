import type { ConnectorContext, Detected } from '@t2tm/core';
import { describe, expect, it, vi } from 'vitest';
import { apiBase, GitHubApiError, githubIssues } from '../src/sources/github-issues';

const detected: Detected = {
  instance: 'github.com',
  key: 'octo/demo#7',
  url: 'https://github.com/octo/demo/issues/7',
};

function context(body: unknown, status = 200, token: string | null = null) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(JSON.stringify(body), { status }));
  const credential = async (key: string) => (key === 'token' ? token : null);
  return { fetch, credential } satisfies ConnectorContext;
}

describe('githubIssues.page.detect', () => {
  const detect = (url: string, instances: string[] = []) => githubIssues.page.detect(url, instances);

  it('drops anything after the number', () => {
    expect(detect('https://github.com/octo/demo/pull/12/files')).toEqual({
      instance: 'github.com',
      key: 'octo/demo#12',
      url: 'https://github.com/octo/demo/pull/12',
    });
  });

  it('accepts a trailing slash', () => {
    expect(detect('https://github.com/octo/demo/issues/7/')).toEqual(detected);
  });

  it('detects another host only when it is a known instance', () => {
    const url = 'https://git.corp.example/octo/demo/issues/7';
    expect(detect(url, ['git.corp.example'])).toEqual({ instance: 'git.corp.example', key: 'octo/demo#7', url });
    expect(detect(url)).toBeNull();
  });

  it('detects the demo server on 127.0.0.1', () => {
    const url = 'http://127.0.0.1:4173/octo/demo/issues/7';
    expect(detect(url)).toEqual({ instance: '127.0.0.1:4173', key: 'octo/demo#7', url });
  });

  it.each([
    'orgs',
    'settings',
    'marketplace',
    'explore',
    'topics',
    'sponsors',
    'notifications',
    'login',
    'features',
    'pricing',
    'about',
    'apps',
  ])('ignores the reserved owner %s', (owner) => {
    expect(detect(`https://github.com/${owner}/demo/issues/7`)).toBeNull();
  });

  it.each([
    'https://github.com/octo/demo/issues',
    'https://github.com/octo/demo/issues/new',
    'https://github.com/octo/demo/issues/7abc',
    'not a url',
  ])('ignores %s', (url) => {
    expect(detect(url)).toBeNull();
  });
});

describe('githubIssues.page.readPage', () => {
  it('leaves out what the page does not show', () => {
    const doc = { querySelector: () => null } as unknown as Document;
    expect(githubIssues.page.readPage(detected, doc)).toStrictEqual({});
  });
});

describe('apiBase', () => {
  it.each([
    ['github.com', 'https://api.github.com'],
    ['localhost:4173', 'http://localhost:4173/api/v3'],
    ['127.0.0.1:4173', 'http://127.0.0.1:4173/api/v3'],
    ['git.corp.example', 'https://git.corp.example/api/v3'],
  ])('of %s is %s', (instance, base) => {
    expect(apiBase(instance)).toBe(base);
  });
});

describe('githubIssues.connector.fetchTicket', () => {
  const issue = (fields: Record<string, unknown>) => ({ title: 'Checkout fails', state: 'open', ...fields });
  const fetchTicket = (fields: Record<string, unknown>) =>
    githubIssues.connector.fetchTicket(detected, context(issue(fields)));

  it('maps every field', async () => {
    const ticket = await fetchTicket({
      user: { login: 'octocat', id: 1, avatar_url: 'https://x.test/octocat.png' },
      assignee: { login: 'hubot', id: 2 },
      labels: [{ name: 'bug' }],
      milestone: { due_on: '2027-01-15T07:00:00Z' },
      body: 'Steps to reproduce',
    });
    expect(ticket).toStrictEqual({
      title: 'Checkout fails',
      type: 'Issue',
      status: 'Open',
      assignee: { name: 'hubot', externalId: '2' },
      reporter: { name: 'octocat', avatarUrl: 'https://x.test/octocat.png', externalId: '1' },
      labels: ['bug'],
      project: { key: 'demo', name: 'octo/demo' },
      description: 'Steps to reproduce',
      dueDate: '2027-01-15',
    });
  });

  it.each([null, ''])('leaves out what is empty (body %j)', async (body) => {
    expect(await fetchTicket({ body, assignee: null, milestone: { due_on: null } })).toStrictEqual({
      title: 'Checkout fails',
      type: 'Issue',
      status: 'Open',
      labels: [],
      project: { key: 'demo', name: 'octo/demo' },
    });
  });

  it('maps a closed issue', async () => {
    expect((await fetchTicket({ state: 'closed' })).status).toBe('Closed');
  });

  it.each([
    ['open', null, 'Open'],
    ['closed', null, 'Closed'],
    ['closed', '2027-01-02T00:00:00Z', 'Merged'],
  ])('maps a %s pull request merged at %s to %s', async (state, merged_at, status) => {
    expect(await fetchTicket({ state, pull_request: { merged_at } })).toMatchObject({
      type: 'Pull request',
      status,
    });
  });

  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };

  it('requests the issue without cookies or a token', async () => {
    const ctx = context(issue({}));
    await githubIssues.connector.fetchTicket(detected, ctx);
    expect(ctx.fetch.mock.calls).toStrictEqual([
      ['https://api.github.com/repos/octo/demo/issues/7', { credentials: 'omit', headers }],
    ]);
  });

  it('sends the token when one is stored', async () => {
    const ctx = context(issue({}), 200, 't');
    await githubIssues.connector.fetchTicket(detected, ctx);
    expect(ctx.fetch.mock.calls[0]?.[1]).toStrictEqual({
      credentials: 'omit',
      headers: { ...headers, Authorization: 'Bearer t' },
    });
  });

  it('rejects with the status of a failed response', async () => {
    const result = githubIssues.connector.fetchTicket(detected, context({}, 404));
    await expect(result).rejects.toBeInstanceOf(GitHubApiError);
    await expect(result).rejects.toMatchObject({ status: 404 });
  });
});

describe('githubIssues.connector.identify', () => {
  const identify = (ctx: ConnectorContext) => githubIssues.connector.identify?.('github.com', ctx);
  const user = { login: 'octocat', id: 1, name: null, avatar_url: 'https://x.test/octocat.png' };
  const identity = { name: 'octocat', externalId: '1', avatarUrl: 'https://x.test/octocat.png' };

  it('returns the token owner', async () => {
    const ctx = context(user, 200, 't');
    expect(await identify(ctx)).toStrictEqual(identity);
    expect(ctx.fetch.mock.calls[0]?.[0]).toBe('https://api.github.com/user');
  });

  it('prefers the display name', async () => {
    expect(await identify(context({ ...user, name: 'The Octocat' }, 200, 't'))).toStrictEqual({
      ...identity,
      name: 'The Octocat',
    });
  });

  it('returns null without a token, asking nothing', async () => {
    const ctx = context(user);
    expect(await identify(ctx)).toBeNull();
    expect(ctx.fetch).not.toHaveBeenCalled();
  });

  it('returns null on a failed response', async () => {
    expect(await identify(context(user, 401, 't'))).toBeNull();
  });

  it('returns null when the request throws', async () => {
    const ctx = context(user, 200, 't');
    ctx.fetch.mockRejectedValue(new Error('offline'));
    expect(await identify(ctx)).toBeNull();
  });
});

describe('githubIssues settings', () => {
  it('declares an optional token secret', () => {
    expect(githubIssues.settings.map((f) => [f.key, f.kind, f.required])).toEqual([['token', 'secret', undefined]]);
  });
});
