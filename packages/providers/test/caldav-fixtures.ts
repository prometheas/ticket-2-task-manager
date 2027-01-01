import { vi } from 'vitest';

/** Response shapes as iCloud sends them: a default namespace restated on each element. */
const principalXml = (href: string) => `<?xml version="1.0" encoding="UTF-8"?>
<multistatus xmlns="DAV:"><response><href>/</href><propstat><prop>
<current-user-principal xmlns="DAV:"><href xmlns="DAV:">${href}</href></current-user-principal>
</prop><status>HTTP/1.1 200 OK</status></propstat></response></multistatus>`;

const homeXml = (href: string) => `<?xml version="1.0" encoding="UTF-8"?>
<multistatus xmlns="DAV:"><response><href>/123/principal/</href><propstat><prop>
<calendar-home-set xmlns="urn:ietf:params:xml:ns:caldav"><href xmlns="DAV:">${href}</href></calendar-home-set>
</prop><status>HTTP/1.1 200 OK</status></propstat></response></multistatus>`;

function collection(path: string, name: string, component: string): string {
  return `<response><href>/123/calendars/${path}/</href><propstat><prop>
<displayname xmlns="DAV:">${name}</displayname>
<supported-calendar-component-set xmlns="urn:ietf:params:xml:ns:caldav"><comp xmlns="urn:ietf:params:xml:ns:caldav" name="${component}"/></supported-calendar-component-set>
</prop><status>HTTP/1.1 200 OK</status></propstat></response>`;
}

export function listsXml(...collections: [path: string, name: string, component: string][]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<multistatus xmlns="DAV:"><response><href>/123/calendars/</href><propstat><prop>
<supported-calendar-component-set xmlns="urn:ietf:params:xml:ns:caldav"/>
</prop><status>HTTP/1.1 404 Not Found</status></propstat></response>
${collections.map((args) => collection(...args)).join('\n')}</multistatus>`;
}

export const TWO_LISTS = listsXml(
  ['home', 'Home', 'VEVENT'],
  ['reminders', 'Reminders', 'VTODO'],
  ['work', 'Work', 'VTODO'],
);

export interface Call {
  url: string;
  method: string;
  headers: Headers;
  body: string;
  redirect?: RequestRedirect;
}

/** Serves discovery and accepts PUT. `calls` records every request in order. */
export function caldavServer({
  principal = '/123/principal/',
  home = 'https://p01-caldav.icloud.com:443/123/calendars/',
  lists = TWO_LISTS,
  discoveryStatus = 207,
  putStatus = 201,
} = {}) {
  const calls: Call[] = [];
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({
      url,
      method,
      headers: new Headers(init?.headers),
      body: String(init?.body ?? ''),
      redirect: init?.redirect,
    });
    if (method === 'PUT') return new Response(null, { status: putStatus });
    if (discoveryStatus !== 207) return new Response('', { status: discoveryStatus });
    const { pathname } = new URL(url);
    const xml = pathname === '/' ? principalXml(principal) : pathname === '/123/principal/' ? homeXml(home) : lists;
    return new Response(xml, { status: 207 });
  });
  return { fetch, calls };
}
