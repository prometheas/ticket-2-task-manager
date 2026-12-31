import type { ConnectorContext, Identity, PriorityLevel, Ticket, TicketSource } from '@t2tm/core';
import { adfToText } from './adf';

const ISSUE_KEY = '[A-Z][A-Z0-9_]+-\\d+';
const BROWSE_PATH = new RegExp(`/browse/(${ISSUE_KEY})`);
const SELECTED_ISSUE = new RegExp(`^${ISSUE_KEY}$`);
/** Allowed so the bundled demo server can stand in for a Jira site. */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
const FIELDS = 'summary,status,assignee,reporter,priority,labels,duedate,issuetype,project,description';
const TITLE = '[data-testid="issue.views.issue-base.foundation.summary.heading"], #summary-val';
const STATUS = '[data-testid="issue.views.issue-base.foundation.status.status-field-wrapper"], #status-val';

const PRIORITY_LEVELS: Record<string, PriorityLevel> = {
  Highest: 'high',
  High: 'high',
  Medium: 'medium',
  Low: 'low',
  Lowest: 'low',
};

interface JiraUser {
  accountId?: string;
  displayName?: string;
  emailAddress?: string;
  avatarUrls?: Record<string, string>;
}

interface JiraIssue {
  fields: {
    summary?: string;
    status?: { name: string } | null;
    issuetype?: { name: string } | null;
    priority?: { name: string } | null;
    assignee?: JiraUser | null;
    reporter?: JiraUser | null;
    labels?: string[];
    duedate?: string | null;
    project?: { key: string; name: string } | null;
    description?: unknown;
  };
}

export class JiraApiError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Jira API request failed with status ${status}`);
    this.name = 'JiraApiError';
    this.status = status;
  }
}

/**
 * How to authenticate a request: Basic auth when an email and API token are both
 * set, else the browser session.
 */
export function jiraAuth(
  email: string | undefined,
  token: string | null,
): { headers: Record<string, string>; credentials: RequestCredentials } {
  const user = email?.trim();
  const secret = token?.trim();
  if (user && secret) {
    try {
      return { headers: { Authorization: `Basic ${btoa(`${user}:${secret}`)}` }, credentials: 'omit' };
    } catch {
      // btoa rejects characters outside Latin-1; the session still works.
    }
  }
  return { headers: {}, credentials: 'include' };
}

async function getJson(instance: string, path: string, ctx: ConnectorContext): Promise<unknown> {
  const scheme = LOCAL_HOST.test(instance) ? 'http' : 'https';
  const auth = jiraAuth(ctx.account?.settings.email, await ctx.credential('apiToken'));
  const res = await ctx.fetch(`${scheme}://${instance}${path}`, {
    credentials: auth.credentials,
    headers: { Accept: 'application/json', ...auth.headers },
  });
  if (!res.ok) throw new JiraApiError(res.status);
  return res.json();
}

function toIdentity(user: JiraUser | null | undefined): Identity | undefined {
  if (!user?.displayName) return undefined;
  const avatarUrl = user.avatarUrls?.['48x48'];
  return {
    name: user.displayName,
    ...(user.emailAddress && { email: user.emailAddress }),
    ...(avatarUrl && { avatarUrl }),
    ...(user.accountId && { externalId: user.accountId }),
  };
}

function toTicket({ fields }: JiraIssue): Partial<Ticket> {
  const { summary, status, issuetype, priority, labels, duedate, project } = fields;
  const level = priority ? PRIORITY_LEVELS[priority.name] : undefined;
  const assignee = toIdentity(fields.assignee);
  const reporter = toIdentity(fields.reporter);
  const description = adfToText(fields.description);
  return {
    ...(summary && { title: summary }),
    ...(status && { status: status.name }),
    ...(issuetype && { type: issuetype.name }),
    ...(priority && { priority: { label: priority.name, ...(level && { level }) } }),
    ...(assignee && { assignee }),
    ...(reporter && { reporter }),
    ...(project && { project: { key: project.key, name: project.name } }),
    labels: labels ?? [],
    ...(description && { description }),
    ...(duedate && { dueDate: duedate }),
  };
}

/** Jira Cloud only; custom hosts are not supported yet (ROADMAP M6). */
export const jiraCloud: TicketSource = {
  id: 'jira',
  name: 'Jira',
  hosts: ['https://*.atlassian.net/*', 'http://localhost/*', 'http://127.0.0.1/*'],
  settings: [
    { key: 'email', label: 'Atlassian account email', kind: 'email', help: 'Only needed together with an API token.' },
    {
      key: 'apiToken',
      label: 'API token',
      kind: 'secret',
      help: 'Optional. Create one at id.atlassian.com under Security. Used instead of your browser session.',
    },
  ],
  capabilities: { api: true, dom: true, identity: true, dueDate: true, priority: true, description: true },

  page: {
    detect(url, instances) {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return null;
      }
      const { host, origin, pathname, searchParams } = parsed;
      if (!host.endsWith('.atlassian.net') && !instances.includes(host) && !LOCAL_HOST.test(host)) return null;
      // Boards and backlogs name the open issue in the query string.
      const selected = searchParams.get('selectedIssue');
      const key = BROWSE_PATH.exec(pathname)?.[1] ?? (selected && SELECTED_ISSUE.test(selected) ? selected : null);
      return key ? { instance: host, key, url: `${origin}/browse/${key}` } : null;
    },

    readPage(_detected, doc) {
      const title = doc.querySelector(TITLE)?.textContent?.trim();
      const status = doc.querySelector(STATUS)?.textContent?.trim();
      return { ...(title && { title }), ...(status && { status }) };
    },
  },

  connector: {
    async fetchTicket(detected, ctx) {
      const issue = await getJson(detected.instance, `/rest/api/3/issue/${detected.key}?fields=${FIELDS}`, ctx);
      return toTicket(issue as JiraIssue);
    },

    async identify(instance, ctx) {
      try {
        const user = await getJson(instance, '/rest/api/3/myself', ctx);
        return toIdentity(user as JiraUser) ?? null;
      } catch {
        return null;
      }
    },
  },
};
