// Fake Jira Cloud: the REST endpoints, issue pages and board the extension reads.
import { html, send } from './respond.mjs';

const adf = (paras) => ({ type: 'doc', version: 1, content: paras.map((p) => Array.isArray(p)
  ? { type: 'bulletList', content: p.map((t) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })) }
  : { type: 'paragraph', content: [{ type: 'text', text: p }] }) });

const issues = {
  'DEMO-42': { summary: 'Checkout button unresponsive on iOS Safari', status: 'In Progress', type: 'Bug', priority: 'High', assignee: 'Jane Doe', reporter: 'Sam Lee', labels: ['frontend', 'safari'], duedate: '2026-12-31',
    description: adf(['Tapping Checkout on iOS Safari does nothing.', ['Add any item to cart', 'Tap Checkout', 'Observe: no navigation'], 'Works fine on Chrome.']) },
  'DEMO-7': { summary: 'Add dark mode to settings page', status: 'To Do', type: 'Story', priority: 'Medium', assignee: null, reporter: 'Priya N.', labels: ['design'], duedate: null,
    description: adf(['Respect prefers-color-scheme and add a manual toggle.']) },
  'DEMO-13': { summary: 'Rotate API keys quarterly', status: 'Done', type: 'Task', priority: 'Low', assignee: 'Jane Doe', reporter: 'Ops Bot', labels: [], duedate: null, description: null },
};

const person = (name) => (name ? { displayName: name, emailAddress: `${name.toLowerCase().replace(/[^a-z]/g, '.')}@example.com`, avatarUrls: { '48x48': `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(name)}` } } : null);

export function handle(url, req, res) {
  let m;
  if (url.pathname === '/rest/api/3/myself') return send(res, 200, 'application/json', JSON.stringify({ displayName: 'Demo User', emailAddress: 'demo@example.com', avatarUrls: { '48x48': 'https://api.dicebear.com/9.x/initials/svg?seed=Demo%20User' } }));
  if ((m = url.pathname.match(/^\/rest\/api\/3\/issue\/([A-Z]+-\d+)/))) {
    const i = issues[m[1]];
    if (!i) return send(res, 404, 'application/json', '{"errorMessages":["Issue does not exist"]}');
    return send(res, 200, 'application/json', JSON.stringify({ key: m[1], fields: { summary: i.summary, status: { name: i.status }, issuetype: { name: i.type }, priority: { name: i.priority }, assignee: person(i.assignee), reporter: person(i.reporter), labels: i.labels, duedate: i.duedate, project: { key: 'DEMO', name: 'Demo Project' }, description: i.description } }));
  }
  if ((m = url.pathname.match(/^\/browse\/([A-Z]+-\d+)/))) {
    const i = issues[m[1]];
    if (!i) return send(res, 404, 'text/html', '<h1>Issue not found</h1>');
    return send(res, 200, 'text/html', html('issue.html').replaceAll('{{KEY}}', m[1]).replaceAll('{{TITLE}}', i.summary).replaceAll('{{STATUS}}', i.status).replaceAll('{{ASSIGNEE}}', i.assignee ?? 'Unassigned'));
  }
  if (url.pathname === '/board' || url.pathname === '/') {
    const cards = Object.entries(issues).map(([k, i]) => `<a class="card" href="/board?selectedIssue=${k}"><span class="key">${k}</span>${i.summary}<span class="st">${i.status}</span></a>`).join('');
    const sel = url.searchParams.get('selectedIssue');
    const detail = sel && issues[sel] ? `<aside class="detail"><h2>${sel}</h2><p>${issues[sel].summary}</p><p class="muted">This mimics Jira’s board side panel: the URL carries ?selectedIssue=, which the extension picks up without a page load.</p></aside>` : '';
    return send(res, 200, 'text/html', html('board.html').replace('{{CARDS}}', cards).replace('{{DETAIL}}', detail).replace('{{ISSUES_JSON}}', JSON.stringify(Object.fromEntries(Object.entries(issues).map(([k, i]) => [k, { summary: i.summary }])))));
  }
  return false;
}
