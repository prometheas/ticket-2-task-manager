import type { Identity, Ticket, TicketSource } from '@t2tm/core';

const PATH = /^\/([^/]+)\/([^/]+)\/(issues|pull)\/(\d+)/;

export const githubIssues: TicketSource = {
  id: 'github',
  name: 'GitHub Issues',
  glyph: '🐙',
  matches: ['https://github.com/*'],
  settingsFields: [
    { key: 'token', label: 'Personal access token', kind: 'secret', placeholder: 'github_pat_…', help: 'Optional. Needed for private repos and higher rate limits.' },
  ],
  capabilities: { api: true, dom: true, identity: true },

  detect(url) {
    let u: URL;
    try { u = new URL(url); } catch { return null; }
    if (u.host !== 'github.com') return null;
    const m = u.pathname.match(PATH);
    if (!m) return null;
    const [, owner, repo, kind, num] = m;
    return { instance: 'github.com', key: `${owner}/${repo}#${num}`, url: `${u.origin}/${owner}/${repo}/${kind}/${num}` };
  },

  async extract(d, ctx) {
    const [, owner, repo, kind, num] = new URL(d.url).pathname.match(PATH)!;
    const base: Ticket = { sourceId: 'github', instance: 'github.com', key: d.key, title: d.key, url: d.url, labels: [], project: { key: repo ?? '', name: `${owner}/${repo}` }, fidelity: 'url' };
    try {
      const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
      const token = ctx.account?.settings.token;
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await ctx.fetch(`https://api.github.com/repos/${owner}/${repo}/${kind === 'pull' ? 'pulls' : 'issues'}/${num}`, { headers });
      if (res.ok) {
        const j = (await res.json()) as Record<string, any>;
        return {
          ...base,
          title: j.title ?? base.title,
          status: j.merged ? 'merged' : j.state,
          type: kind === 'pull' ? 'Pull request' : 'Issue',
          assignee: j.assignee ? { name: j.assignee.login, avatarUrl: j.assignee.avatar_url } : undefined,
          reporter: j.user ? { name: j.user.login, avatarUrl: j.user.avatar_url } : undefined,
          labels: (j.labels ?? []).map((l: any) => (typeof l === 'string' ? l : l.name)),
          dueDate: j.milestone?.due_on ? String(j.milestone.due_on).slice(0, 10) : undefined,
          description: j.body ?? undefined,
          fidelity: 'api',
        };
      }
    } catch { /* fall through */ }
    const doc = ctx.document;
    if (doc) {
      const title = doc.querySelector<HTMLElement>('bdi.js-issue-title, [data-testid="issue-title"], h1 bdi, h1')?.textContent?.trim();
      if (title) return { ...base, title, fidelity: 'dom' };
    }
    return base;
  },

  async identify(_instance, ctx): Promise<Identity | null> {
    const login = ctx.document?.querySelector<HTMLMetaElement>('meta[name="user-login"]')?.content;
    return login ? { name: login } : null;
  },
};
