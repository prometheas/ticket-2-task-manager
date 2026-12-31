// Fake GitHub: one issue page and the REST calls the extension makes, under /api/v3 as on Enterprise.
import { html, send } from './respond.mjs';

const user = (id, login) => ({ id, login, avatar_url: `https://api.dicebear.com/9.x/initials/svg?seed=${login}` });

const issue = {
  number: 7,
  title: 'Checkout button unresponsive on iOS Safari',
  state: 'open',
  user: user(2, 'sam-lee'),
  assignee: user(3, 'jane-doe'),
  labels: [{ name: 'bug' }, { name: 'frontend' }],
  milestone: { due_on: '2027-01-15T07:00:00Z' },
  body: 'Tapping Checkout on iOS Safari does nothing. It works in Chrome.',
};

export function handle(url, req, res) {
  if (url.pathname === '/octo/demo/issues/7') return send(res, 200, 'text/html', html('github-issue.html').replaceAll('{{TITLE}}', issue.title).replaceAll('{{STATE}}', 'Open'));
  if (url.pathname === '/api/v3/repos/octo/demo/issues/7') return send(res, 200, 'application/json', JSON.stringify(issue));
  if (url.pathname === '/api/v3/user') {
    if (!req.headers.authorization) return send(res, 401, 'application/json', '{"message":"Requires authentication"}');
    return send(res, 200, 'application/json', JSON.stringify(user(1, 'demo-user')));
  }
  return false;
}
