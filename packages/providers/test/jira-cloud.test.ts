import type { ConnectorContext, Detected, TrackerAccount } from '@t2tm/core';
import { describe, expect, it, vi } from 'vitest';
import { JiraApiError, jiraAuth, jiraCloud } from '../src/sources/jira-cloud';

const detected: Detected = {
  instance: 'acme.atlassian.net',
  key: 'ACME-12',
  url: 'https://acme.atlassian.net/browse/ACME-12',
};

function context(body: unknown, status = 200): ConnectorContext {
  return {
    fetch: async () => new Response(JSON.stringify(body), { status }),
    credential: async () => null,
  };
}

function issue(fields: Record<string, unknown>) {
  return { key: 'ACME-12', fields: { summary: 'Fix login', ...fields } };
}

describe('jiraCloud.page.detect', () => {
  const detect = (url: string, instances: string[] = []) => jiraCloud.page.detect(url, instances);

  it('detects an issue page', () => {
    expect(detect('https://acme.atlassian.net/browse/ACME-12')).toEqual(detected);
  });

  it('detects the selected issue on a board', () => {
    expect(
      detect('https://acme.atlassian.net/jira/software/projects/ACME/boards/1?selectedIssue=ACME-7'),
    ).toEqual({
      instance: 'acme.atlassian.net',
      key: 'ACME-7',
      url: 'https://acme.atlassian.net/browse/ACME-7',
    });
  });

  it('detects a custom host only when it is a known instance', () => {
    const url = 'https://jira.corp.example/browse/OPS-1';
    expect(detect(url, ['jira.corp.example'])).toEqual({ instance: 'jira.corp.example', key: 'OPS-1', url });
    expect(detect(url)).toBeNull();
  });

  it('detects the demo server on localhost', () => {
    const url = 'http://localhost:4173/browse/DEMO-42';
    expect(detect(url)).toEqual({ instance: 'localhost:4173', key: 'DEMO-42', url });
  });

  it('ignores a page without an issue', () => {
    expect(detect('https://acme.atlassian.net/jira/dashboards')).toBeNull();
  });
});

describe('jiraCloud.connector.fetchTicket', () => {
  const fetchTicket = (fields: Record<string, unknown>) =>
    jiraCloud.connector.fetchTicket(detected, context(issue(fields)));

  it.each([
    ['Highest', 'high'],
    ['High', 'high'],
    ['Medium', 'medium'],
    ['Low', 'low'],
    ['Lowest', 'low'],
  ])('maps priority %s to %s', async (label, level) => {
    expect((await fetchTicket({ priority: { name: label } })).priority).toEqual({ label, level });
  });

  it('gives an unknown priority no level', async () => {
    expect((await fetchTicket({ priority: { name: 'Blocker' } })).priority).toStrictEqual({ label: 'Blocker' });
  });

  it('maps people and the description, leaving out what is empty', async () => {
    const ticket = await fetchTicket({
      assignee: {
        displayName: 'Jane Doe',
        emailAddress: 'jane@example.com',
        avatarUrls: { '48x48': 'https://x.test/jane.png' },
      },
      reporter: null,
      description: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Steps' }] }],
      },
      duedate: null,
    });
    expect(ticket).toStrictEqual({
      title: 'Fix login',
      assignee: { name: 'Jane Doe', email: 'jane@example.com', avatarUrl: 'https://x.test/jane.png' },
      labels: [],
      description: 'Steps',
    });
  });

  it('requests the issue from the site with the session cookie', async () => {
    const requests: [string, RequestInit | undefined][] = [];
    const ctx = context(issue({}));
    await jiraCloud.connector.fetchTicket(
      { instance: 'localhost:4173', key: 'DEMO-42', url: 'http://localhost:4173/browse/DEMO-42' },
      {
        ...ctx,
        fetch: (input, init) => {
          requests.push([String(input), init]);
          return ctx.fetch(input, init);
        },
      },
    );
    expect(requests).toEqual([
      [
        'http://localhost:4173/rest/api/3/issue/DEMO-42?fields=summary,status,assignee,reporter,priority,labels,duedate,issuetype,project,description',
        { credentials: 'include', headers: { Accept: 'application/json' } },
      ],
    ]);
  });

  it('rejects with the status of a failed response', async () => {
    const result = jiraCloud.connector.fetchTicket(detected, context({}, 401));
    await expect(result).rejects.toBeInstanceOf(JiraApiError);
    await expect(result).rejects.toMatchObject({ status: 401 });
  });
});

describe('jiraCloud.connector.identify', () => {
  const identify = (ctx: ConnectorContext) => jiraCloud.connector.identify?.(detected.instance, ctx);
  const myself = { accountId: 'abc', displayName: 'Demo User', emailAddress: 'demo@example.com' };

  it('returns the signed-in user', async () => {
    expect(await identify(context(myself))).toStrictEqual({
      name: 'Demo User',
      email: 'demo@example.com',
      externalId: 'abc',
    });
  });

  it('returns null on a failed response', async () => {
    expect(await identify(context(myself, 403))).toBeNull();
  });

  it('returns null when the request throws', async () => {
    const ctx = context(myself);
    expect(await identify({ ...ctx, fetch: async () => Promise.reject(new Error('offline')) })).toBeNull();
  });
});

describe('jiraCloud API token login', () => {
  const account: TrackerAccount = {
    id: 'acc-1',
    sourceId: 'jira',
    instance: detected.instance,
    label: 'Acme',
    credentials: {},
    settings: {},
    defaults: {},
    discoveredAt: '2026-12-30T00:00:00.000Z',
  };

  /** The request init sent for a ticket fetch with the given email and stored secrets. */
  async function sentInit(email: string | undefined, secrets: Record<string, string>) {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(JSON.stringify(issue({}))));
    await jiraCloud.connector.fetchTicket(detected, {
      fetch,
      account: { ...account, settings: email ? { email } : {} },
      credential: async (key) => secrets[key] ?? null,
    });
    return fetch.mock.calls[0]?.[1];
  }

  const session = { credentials: 'include', headers: { Accept: 'application/json' } };

  it('declares email and apiToken settings', () => {
    expect(jiraCloud.settings.map((f) => [f.key, f.kind])).toEqual([
      ['email', 'email'],
      ['apiToken', 'secret'],
    ]);
  });

  it('uses Basic auth and omits cookies when email and token are present', async () => {
    expect(await sentInit('a@b.c', { apiToken: 'tok' })).toEqual({
      credentials: 'omit',
      headers: { Accept: 'application/json', Authorization: `Basic ${btoa('a@b.c:tok')}` },
    });
  });

  it('uses the browser session without a token', async () => {
    expect(await sentInit('a@b.c', {})).toStrictEqual(session);
  });

  it('uses the browser session when the token has no email', async () => {
    expect(await sentInit(undefined, { apiToken: 'tok' })).toStrictEqual(session);
  });

  it('trims the email and token', () => {
    expect(jiraAuth(' a@b.c ', 'tok\n')).toEqual({
      headers: { Authorization: `Basic ${btoa('a@b.c:tok')}` },
      credentials: 'omit',
    });
  });

  it('falls back to the session when the email is not Latin-1', () => {
    // U+0142 is outside Latin-1, so btoa throws; U+00FC would not.
    expect(jiraAuth('ł@b.c', 'tok')).toEqual({ headers: {}, credentials: 'include' });
  });
});
