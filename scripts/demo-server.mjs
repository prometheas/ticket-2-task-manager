// Fake providers on http://localhost:4173 so the extension can be tried without real accounts.
import { createServer } from 'node:http';
import * as caldav from './demo/caldav.mjs';
import * as github from './demo/github.mjs';
import * as jira from './demo/jira.mjs';
import { send } from './demo/respond.mjs';

const PORT = Number(process.env.PORT ?? 4173);
const fakes = [jira, github, caldav];

createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === '/favicon.ico') return send(res, 204, 'image/x-icon', '');
  if (!fakes.some((fake) => fake.handle(url, req, res))) send(res, 404, 'text/plain', 'not found');
}).listen(PORT, '127.0.0.1', () => {
  const base = `http://localhost:${PORT}`;
  console.log(`Demo Jira at ${base}/browse/DEMO-42  (board: ${base}/board), GitHub at ${base}/octo/demo/issues/7, CalDAV at ${base}/caldav/`);
});
