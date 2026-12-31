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
  return elements(xml, prop)
    .flatMap((content) => elements(content, 'href'))
    .map((href) => resolveHref(href, base));
}

/** The collections of a multistatus that take VTODO items. */
export function parseLists(xml: string, base: string): CalDavList[] {
  return elements(xml, 'response').flatMap((response) => {
    const [href] = elements(response, 'href');
    const [components = ''] = elements(response, 'supported-calendar-component-set');
    if (!href || !/\sname\s*=\s*["']VTODO["']/.test(components)) return [];
    const [name = ''] = elements(response, 'displayname');
    return [{ name: decodeEntities(name).trim(), href: resolveHref(href, base) }];
  });
}

/** `credentials: 'omit'` leaves out cookies and keeps a 401 from opening the browser's sign-in dialog. */
async function request(url: string, init: RequestInit & { method: string }, fetch: Fetch): Promise<Response> {
  const res = await fetch(url, { ...init, credentials: 'omit' });
  if (!res.ok) throw new CalDavError(res.status, init.method);
  return res;
}

async function propfind(url: string, depth: '0' | '1', props: string, auth: string, fetch: Fetch): Promise<string> {
  const body = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>${props}</d:prop></d:propfind>`;
  const headers = { Authorization: auth, Depth: depth, 'Content-Type': 'text/xml; charset=utf-8' };
  const res = await request(url, { method: 'PROPFIND', headers, body }, fetch);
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
    await propfind(root, '0', PRINCIPAL_PROP, auth, fetch),
    'current-user-principal',
    root,
  );
  const home = firstHref(
    await propfind(principal, '0', HOME_PROP, auth, fetch),
    'calendar-home-set',
    principal,
  );
  return parseLists(await propfind(home, '1', LIST_PROPS, auth, fetch), home);
}

/** Creates the item at `href`; `If-None-Match` keeps it from replacing one already there. */
export async function putTodo(href: string, auth: string, body: string, fetch: Fetch): Promise<void> {
  const headers = {
    Authorization: auth,
    'Content-Type': 'text/calendar; charset=utf-8',
    'If-None-Match': '*',
  };
  await request(href, { method: 'PUT', headers, body }, fetch);
}
