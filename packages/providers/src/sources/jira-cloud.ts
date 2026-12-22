import type { DetectedTicket, Identity, SourceContext, Ticket, TicketSource } from '@t2tm/core';
import { adfToText } from './adf';

const KEY = /[A-Z][A-Z0-9_]+-\d+/;
const FIELDS = 'summary,status,assignee,reporter,priority,labels,duedate,issuetype,project,description';

function isJiraHost(host: string, known: string[]): boolean {
  // localhost is allowed so the bundled demo server can stand in for a Jira site.
  return host.endsWith('.atlassian.net') || known.includes(host) || /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
}

function originFor(instance: string): string {
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(instance) ? `http://${instance}` : `https://${instance}`;
}

/** Jira Cloud. Also works for self-hosted Jira when the host is added as a custom instance. */
export const jiraCloud: TicketSource = {
  id: 'jira',
  name: 'Jira',
  glyph: '🟦',
  matches: ['https://*.atlassian.net/*'],
  settingsFields: [],
  capabilities: { api: true, dom: true, identity: true },

  detect(url, known) {
    let u: URL;
    try { u = new URL(url); } catch { return null; }
    if (!isJiraHost(u.host, known)) return null;
    // /browse/KEY-1 on the issue page
    const m = u.pathname.match(new RegExp(`/browse/(${KEY.source})`));
    // ?selectedIssue=KEY-1 on boards and backlogs
    const sel = u.searchParams.get('selectedIssue');
    const key = m?.[1] ?? (sel && KEY.test(sel) ? sel : null);
    if (!key) return null;
    return { instance: u.host, key, url: `${u.origin}/browse/${key}` };
  },

  async extract(d, ctx) {
    const origin = originFor(d.instance);
    const base: Ticket = { sourceId: 'jira', instance: d.instance, key: d.key, title: d.key, url: d.url, labels: [], fidelity: 'url' };
    try {
      const res = await ctx.fetch(`${origin}/rest/api/3/issue/${d.key}?fields=${FIELDS}`, { credentials: 'include', headers: { Accept: 'application/json' } });
      if (res.ok) {
        const j = (await res.json()) as { fields: Record<string, any> };
        const f = j.fields;
        return {
          ...base,
          title: f.summary ?? base.title,
          status: f.status?.name,
          type: f.issuetype?.name,
          priority: f.priority?.name,
          assignee: f.assignee ? { name: f.assignee.displayName, email: f.assignee.emailAddress, avatarUrl: f.assignee.avatarUrls?.['48x48'] } : undefined,
          reporter: f.reporter ? { name: f.reporter.displayName, email: f.reporter.emailAddress } : undefined,
          project: f.project ? { key: f.project.key, name: f.project.name } : undefined,
          labels: f.labels ?? [],
          dueDate: f.duedate ?? undefined,
          description: typeof f.description === 'string' ? f.description : adfToText(f.description),
          fidelity: 'api',
        };
      }
    } catch { /* fall through to DOM */ }
    const doc = ctx.document;
    if (doc) {
      const h = doc.querySelector<HTMLElement>('[data-testid="issue.views.issue-base.foundation.summary.heading"], #summary-val, h1');
      const status = doc.querySelector<HTMLElement>('[data-testid="issue.views.issue-base.foundation.status.status-field-wrapper"] button, #status-val');
      const title = h?.textContent?.trim();
      if (title) return { ...base, title, status: status?.textContent?.trim() || undefined, fidelity: 'dom' };
    }
    return base;
  },

  async identify(instance, ctx): Promise<Identity | null> {
    try {
      const res = await ctx.fetch(`${originFor(instance)}/rest/api/3/myself`, { credentials: 'include', headers: { Accept: 'application/json' } });
      if (!res.ok) return null;
      const j = (await res.json()) as { displayName?: string; emailAddress?: string; avatarUrls?: Record<string, string> };
      if (!j.displayName) return null;
      return { name: j.displayName, email: j.emailAddress, avatarUrl: j.avatarUrls?.['48x48'] };
    } catch { return null; }
  },
};

export function parseDetectedForTest(url: string): DetectedTicket | null { return jiraCloud.detect(url, []); }
export type { SourceContext };
