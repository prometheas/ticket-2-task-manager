type Fetch = typeof fetch;

export interface CalDavList {
  name: string;
  href: string;
}

/** Carries the status and method only, never the url or credentials. */
export class CalDavError extends Error {
  readonly status: number;

  constructor(status: number, method: string) {
    super(`CalDAV ${method} failed with status ${status}.`);
    this.name = 'CalDavError';
    this.status = status;
  }
}

/** The message is fixed: the address came from the server and is not to be repeated. */
export class UntrustedHostError extends Error {
  constructor() {
    super('The CalDAV server named an untrusted address, so the password was not sent there.');
    this.name = 'UntrustedHostError';
  }
}

/** For a configured server that is neither https nor local; the message leaves its address out. */
export class InsecureServerError extends Error {
  constructor() {
    super('The CalDAV server must use https, so the password was not sent.');
    this.name = 'InsecureServerError';
  }
}

const PRINCIPAL_PROP = '<d:current-user-principal/>';
const HOME_PROP = '<c:calendar-home-set/>';
const LIST_PROPS = '<d:displayname/><c:supported-calendar-component-set/>';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** `btoa` takes Latin-1 only, so the pair goes through UTF-8 bytes. */
export function basicAuth(user: string, password: string): string {
  const bytes = new TextEncoder().encode(`${user}:${password}`);
  return `Basic ${btoa(String.fromCharCode(...bytes))}`;
}

function decodeEntities(s: string): string {
  return s.replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, hex, decimal, name) =>
    name ? ENTITIES[name.toLowerCase()]! : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(decimal)),
  );
}

/** Turns CDATA into escaped text, so that markup inside it is never matched as elements. */
function escapeCdata(xml: string): string {
  return xml.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, text: string) =>
    text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
  );
}

/**
 * Contents of each `name` element, whatever its namespace prefix; self-closed ones are skipped.
 * Regular expressions because a service worker has no `DOMParser`.
 */
function elements(xml: string, name: string): string[] {
  const pattern = `<(?:[\\w-]+:)?${name}(?:\\s(?:[^>]*[^>/])?)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}\\s*>`;
  return [...xml.matchAll(new RegExp(pattern, 'g'))].map((match) => match[1]!);
}

function resolveHref(href: string, base: string): string {
  return new URL(decodeEntities(href.trim()), base).href;
}

/** The hrefs inside each `prop` element, resolved against `base`. */
export function parseHrefs(xml: string, prop: string, base: string): string[] {
  return elements(escapeCdata(xml), prop)
    .flatMap((content) => elements(content, 'href'))
    .map((href) => resolveHref(href, base));
}

/** iCloud marks these VTODO-capable too, beside the lists: the scheduling collections (the home itself is skipped by href). */
const NOT_A_LIST = new Set(['outbox', 'inbox', 'notification', 'notifications', 'dropbox', 'freebusy']);

const withSlash = (url: string) => (url.endsWith('/') ? url : `${url}/`);

/**
 * The collections of a multistatus that take VTODO items, leaving out `base` (the home) and the
 * scheduling collections; one without a name goes by its last path segment.
 */
export function parseLists(xml: string, base: string): CalDavList[] {
  const home = withSlash(new URL(base).href);
  return elements(escapeCdata(xml), 'response').flatMap((response) => {
    const [href] = elements(response, 'href');
    const [components = ''] = elements(response, 'supported-calendar-component-set');
    if (!href || !/\sname\s*=\s*["']VTODO["']/.test(components)) return [];
    const url = resolveHref(href, base);
    const last = new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? '';
    if (withSlash(url) === home || NOT_A_LIST.has(last)) return [];
    const [displayName = ''] = elements(response, 'displayname');
    const name = decodeEntities(displayName).trim() || last;
    return [{ name: name || url, href: url }];
  });
}

/**
 * Whether `url` may get the password for `server`: on the same origin, or, since iCloud moves
 * each account to its own `pNN-caldav.icloud.com`, over https between icloud.com hosts.
 */
function isTrusted(url: string, server: string): boolean {
  const target = new URL(url);
  const configured = new URL(server);
  if (target.origin === configured.origin) return true;
  return (
    /(^|\.)icloud\.com$/.test(configured.hostname) &&
    target.protocol === 'https:' &&
    target.hostname.endsWith('.icloud.com')
  );
}

/** Basic auth is clear text without https; only the local demo server may do without. */
function isSecure(server: string): boolean {
  const { protocol, hostname } = new URL(server);
  return protocol === 'https:' || hostname === 'localhost' || hostname === '127.0.0.1';
}

/**
 * `credentials: 'omit'` leaves out cookies and keeps a 401 from opening the browser's sign-in dialog.
 * `redirect: 'error'` because a followed redirect would skip `isTrusted` and could resend the task.
 */
async function request(
  url: string,
  server: string,
  init: RequestInit & { method: string },
  fetch: Fetch,
): Promise<Response> {
  if (!isSecure(server)) throw new InsecureServerError();
  if (!isTrusted(url, server)) throw new UntrustedHostError();
  const res = await fetch(url, { ...init, credentials: 'omit', redirect: 'error' });
  if (!res.ok) throw new CalDavError(res.status, init.method);
  return res;
}

async function propfind(
  url: string,
  server: string,
  depth: '0' | '1',
  props: string,
  auth: string,
  fetch: Fetch,
): Promise<string> {
  const body = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>${props}</d:prop></d:propfind>`;
  const headers = { Authorization: auth, Depth: depth, 'Content-Type': 'text/xml; charset=utf-8' };
  const res = await request(url, server, { method: 'PROPFIND', headers, body }, fetch);
  return res.text();
}

function firstHref(xml: string, prop: string, base: string): string {
  const [href] = parseHrefs(xml, prop, base);
  if (!href) throw new Error(`The CalDAV server gave no ${prop}.`);
  return href;
}

/** Finds the reminder lists: server root, then principal, then calendar home. */
export async function discover(server: string, auth: string, fetch: Fetch): Promise<CalDavList[]> {
  const root = server.endsWith('/') ? server : `${server}/`;
  const principal = firstHref(
    await propfind(root, server, '0', PRINCIPAL_PROP, auth, fetch),
    'current-user-principal',
    root,
  );
  const home = firstHref(
    await propfind(principal, server, '0', HOME_PROP, auth, fetch),
    'calendar-home-set',
    principal,
  );
  return parseLists(await propfind(home, server, '1', LIST_PROPS, auth, fetch), home);
}

/**
 * Creates the item at `href`; `If-None-Match` keeps it from replacing one already there.
 * `server` is the configured one, which decides whether `href` may get the password.
 */
export async function putTodo(
  href: string,
  server: string,
  auth: string,
  body: string,
  fetch: Fetch,
): Promise<void> {
  const headers = {
    Authorization: auth,
    'Content-Type': 'text/calendar; charset=utf-8',
    'If-None-Match': '*',
  };
  await request(href, server, { method: 'PUT', headers, body }, fetch);
}
