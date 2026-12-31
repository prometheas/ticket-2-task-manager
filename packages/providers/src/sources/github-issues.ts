import type { ConnectorContext, Detected, Identity, Ticket, TicketSource } from '@t2tm/core';

const ISSUE_PATH = /^\/([^/]+)\/([^/]+)\/(issues|pull)\/(\d+)(?=\/|$)/;
const ISSUE_KEY = /^([^/]+)\/([^/#]+)#(\d+)$/;
/** github.com paths whose first segment is not an account. */
const RESERVED_OWNERS = new Set([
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
]);
/** Allowed so the bundled demo server can stand in for GitHub. */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
const TITLE = 'bdi.js-issue-title, [data-testid="issue-title"], h1 bdi';
const STATUS = '[data-testid="header-state"], .State';

interface GitHubUser {
  id?: number;
  login?: string;
  name?: string | null;
  avatar_url?: string;
}

interface GitHubIssue {
  title?: string;
  state?: string;
  /** Present on pull requests, which the issues endpoint serves too. */
  pull_request?: { merged_at?: string | null };
  user?: GitHubUser | null;
  assignee?: GitHubUser | null;
  labels?: { name: string }[];
  milestone?: { due_on?: string | null } | null;
  body?: string | null;
}

export class GitHubApiError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`GitHub API request failed with status ${status}`);
    this.name = 'GitHubApiError';
    this.status = status;
  }
}

/** Any host but github.com uses the GitHub Enterprise layout, as the demo server does. */
export function apiBase(instance: string): string {
  if (instance === 'github.com') return 'https://api.github.com';
  const scheme = LOCAL_HOST.test(instance) ? 'http' : 'https';
  return `${scheme}://${instance}/api/v3`;
}

async function readToken(ctx: ConnectorContext): Promise<string | undefined> {
  return (await ctx.credential('token'))?.trim() || undefined;
}

async function getJson(url: string, token: string | undefined, ctx: ConnectorContext): Promise<unknown> {
  const res = await ctx.fetch(url, {
    credentials: 'omit',
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
  });
  if (!res.ok) throw new GitHubApiError(res.status);
  return res.json();
}

function toIdentity(user: GitHubUser | null | undefined): Identity | undefined {
  if (!user?.login) return undefined;
  return {
    name: user.login,
    ...(user.avatar_url && { avatarUrl: user.avatar_url }),
    ...(user.id !== undefined && { externalId: String(user.id) }),
  };
}

function toStatus({ state, pull_request }: GitHubIssue): string {
  if (pull_request?.merged_at) return 'Merged';
  return state === 'closed' ? 'Closed' : 'Open';
}

function toTicket(issue: GitHubIssue, { key }: Detected): Partial<Ticket> {
  const [, owner, repo] = ISSUE_KEY.exec(key) ?? [];
  const assignee = toIdentity(issue.assignee);
  const reporter = toIdentity(issue.user);
  const dueDate = issue.milestone?.due_on?.slice(0, 10);
  return {
    ...(issue.title && { title: issue.title }),
    status: toStatus(issue),
    type: issue.pull_request ? 'Pull request' : 'Issue',
    ...(assignee && { assignee }),
    ...(reporter && { reporter }),
    ...(repo && { project: { key: repo, name: `${owner}/${repo}` } }),
    labels: issue.labels?.map((label) => label.name) ?? [],
    ...(issue.body && { description: issue.body }),
    ...(dueDate && { dueDate }),
  };
}

/** github.com only; GitHub Enterprise Server hosts are not supported yet. */
export const githubIssues: TicketSource = {
  id: 'github',
  name: 'GitHub',
  hosts: ['https://github.com/*', 'http://localhost/*', 'http://127.0.0.1/*'],
  settings: [
    {
      key: 'token',
      label: 'Personal access token',
      kind: 'secret',
      placeholder: 'github_pat_…',
      help: 'Optional. Needed for private repositories and to show who you are. A fine-grained token with Issues: read-only is enough.',
    },
  ],
  capabilities: { api: true, dom: true, identity: true, dueDate: true, priority: false, description: true },

  page: {
    detect(url, instances) {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return null;
      }
      const { host, origin, pathname } = parsed;
      if (host !== 'github.com' && !instances.includes(host) && !LOCAL_HOST.test(host)) return null;
      const [, owner, repo, kind, number] = ISSUE_PATH.exec(pathname) ?? [];
      if (!owner || RESERVED_OWNERS.has(owner)) return null;
      return {
        instance: host,
        key: `${owner}/${repo}#${number}`,
        url: `${origin}/${owner}/${repo}/${kind}/${number}`,
      };
    },

    readPage(_detected, doc) {
      const title = doc.querySelector(TITLE)?.textContent?.trim();
      const status = doc.querySelector(STATUS)?.textContent?.trim();
      return { ...(title && { title }), ...(status && { status }) };
    },
  },

  connector: {
    async fetchTicket(detected, ctx) {
      const [, owner, repo, number] = ISSUE_KEY.exec(detected.key) ?? [];
      const url = `${apiBase(detected.instance)}/repos/${owner}/${repo}/issues/${number}`;
      const issue = await getJson(url, await readToken(ctx), ctx);
      return toTicket(issue as GitHubIssue, detected);
    },

    async identify(instance, ctx) {
      try {
        const token = await readToken(ctx);
        // `/user` names the token's owner; without one there is nobody to name.
        if (!token) return null;
        const user = (await getJson(`${apiBase(instance)}/user`, token, ctx)) as GitHubUser;
        const identity = toIdentity(user);
        return identity ? { ...identity, name: user.name || identity.name } : null;
      } catch {
        return null;
      }
    },
  },
};
