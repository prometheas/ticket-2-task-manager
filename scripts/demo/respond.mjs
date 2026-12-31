// Shared by the fakes: reading a page from demo/ and answering a request.
import { readFileSync } from 'node:fs';

export const html = (name) => readFileSync(new URL(`../../demo/${name}`, import.meta.url), 'utf8');

/** Returns true, so a handler can `return send(...)` to say it answered. */
export function send(res, code, type, body, headers = {}) {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...headers });
  res.end(body);
  return true;
}
