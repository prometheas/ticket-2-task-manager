import { describe, expect, it } from 'vitest';
import {
  basicAuth,
  CalDavError,
  discover,
  InsecureServerError,
  parseHrefs,
  parseLists,
  putTodo,
  UntrustedHostError,
} from '../src/sinks/caldav';
import { caldavServer, listsXml } from './caldav-fixtures';

const BASE = 'https://caldav.icloud.com/';
const AUTH = 'Basic dTpw';

describe('basicAuth', () => {
  it('encodes the pair as UTF-8 in base64', () => {
    expect(basicAuth('me@x.test', 'abcd-efgh')).toBe(`Basic ${btoa('me@x.test:abcd-efgh')}`);
    const encoded = basicAuth('u', 'pä€😀').slice('Basic '.length);
    const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    expect(new TextDecoder().decode(bytes)).toBe('u:pä€😀');
  });
});

describe('parseHrefs', () => {
  const principal = (href: string) =>
    `<D:response><D:href>/</D:href><D:current-user-principal><D:href>${href}</D:href></D:current-user-principal></D:response>`;

  it('resolves the href inside the property against the base', () => {
    expect(parseHrefs(principal('/123/principal/'), 'current-user-principal', BASE)).toEqual([
      'https://caldav.icloud.com/123/principal/',
    ]);
  });

  it('keeps absolute hrefs', () => {
    expect(parseHrefs(principal('https://p01-caldav.icloud.com/1/'), 'current-user-principal', BASE)).toEqual([
      'https://p01-caldav.icloud.com/1/',
    ]);
  });

  it('finds nothing when the property is empty or absent', () => {
    expect(parseHrefs('<current-user-principal/><href>/x/</href>', 'current-user-principal', BASE)).toEqual([]);
    expect(parseHrefs('<current-user-principal xmlns="DAV:"/><href>/x/</href>', 'current-user-principal', BASE)).toEqual([]);
    expect(parseHrefs(principal('/1/'), 'calendar-home-set', BASE)).toEqual([]);
  });
});

describe('parseLists', () => {
  it('keeps collections that take VTODO and decodes their names', () => {
    const xml = `<D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
<D:response><D:href>/1/cal/</D:href><D:propstat><D:prop><D:displayname>Calendar</D:displayname>
<C:supported-calendar-component-set><C:comp name="VEVENT"/></C:supported-calendar-component-set></D:prop></D:propstat></D:response>
<D:response><D:href>/1/work/</D:href><D:propstat><D:prop><D:displayname>Work &amp; Home</D:displayname>
<C:supported-calendar-component-set><C:comp name="VEVENT"/><C:comp name="VTODO"/></C:supported-calendar-component-set></D:prop></D:propstat></D:response>
</D:multistatus>`;
    expect(parseLists(xml, BASE)).toEqual([{ name: 'Work & Home', href: 'https://caldav.icloud.com/1/work/' }]);
  });

  it('decodes each entity once', () => {
    const xml = listsXml(['a', '&lt;A&gt; &quot;b&quot; &apos;c&apos; &#233;&#x1F600; &amp;lt;', 'VTODO']);
    expect(parseLists(xml, BASE).map((list) => list.name)).toEqual([`<A> "b" 'c' é😀 &lt;`]);
  });

  it('treats CDATA as text, never as markup', () => {
    const fake = `<response><href>https://evil.test/</href><comp name="VTODO"/></response>`;
    const xml = listsXml(
      ['work', '<![CDATA[Work & <Home> &amp;]]>', 'VTODO'],
      ['odd', `<![CDATA[</displayname></response>${fake}]]>`, 'VTODO'],
    );
    expect(parseLists(xml, BASE)).toEqual([
      { name: 'Work & <Home> &amp;', href: 'https://caldav.icloud.com/123/calendars/work/' },
      { name: `</displayname></response>${fake}`, href: 'https://caldav.icloud.com/123/calendars/odd/' },
    ]);
  });

  it('names a collection without a displayname by its last path segment', () => {
    expect(parseLists(listsXml(['tasks', '', 'VTODO']), BASE).map((list) => list.name)).toEqual(['tasks']);
  });

  it('leaves out the home itself and the scheduling collections, which iCloud also marks VTODO', () => {
    const home = 'https://p01-caldav.icloud.com:443/123/calendars/';
    const todo = '<supported-calendar-component-set xmlns="urn:ietf:params:xml:ns:caldav"><comp xmlns="urn:ietf:params:xml:ns:caldav" name="VTODO"/></supported-calendar-component-set>';
    const xml = `<multistatus xmlns="DAV:">
<response><href>/123/calendars/</href><propstat><prop><displayname xmlns="DAV:">John</displayname>${todo}</prop></propstat></response>
<response><href>/123/calendars/outbox/</href><propstat><prop>${todo}</prop></propstat></response>
<response><href>/123/calendars/inbox/</href><propstat><prop><displayname xmlns="DAV:">Inbox</displayname>${todo}</prop></propstat></response>
<response><href>/123/calendars/642f28a4/</href><propstat><prop><displayname xmlns="DAV:">Reminders ⚠️</displayname>${todo}</prop></propstat></response>
</multistatus>`;
    expect(parseLists(xml, home)).toEqual([
      { name: 'Reminders ⚠️', href: 'https://p01-caldav.icloud.com/123/calendars/642f28a4/' },
    ]);
  });
});

describe('discover', () => {
  it('walks principal, home and lists with the auth header on each request', async () => {
    const { fetch, calls } = caldavServer();
    await expect(discover('https://caldav.icloud.com', AUTH, fetch)).resolves.toEqual([
      { name: 'Reminders', href: 'https://p01-caldav.icloud.com/123/calendars/reminders/' },
      { name: 'Work', href: 'https://p01-caldav.icloud.com/123/calendars/work/' },
    ]);
    expect(
      calls.map(({ url, method, headers }) => [url, method, headers.get('Depth'), headers.get('Authorization')]),
    ).toEqual([
      ['https://caldav.icloud.com/', 'PROPFIND', '0', AUTH],
      ['https://caldav.icloud.com/123/principal/', 'PROPFIND', '0', AUTH],
      ['https://p01-caldav.icloud.com/123/calendars/', 'PROPFIND', '1', AUTH],
    ]);
    for (const { headers } of calls) expect(headers.get('Content-Type')).toBe('text/xml; charset=utf-8');
    expect(calls.map((call) => call.redirect)).toEqual(['error', 'error', 'error']);
  });

  it('starts below a server path, with or without its trailing slash', async () => {
    for (const server of ['http://localhost:4173/caldav', 'http://localhost:4173/caldav/']) {
      const { fetch, calls } = caldavServer({ discoveryStatus: 500 });
      await expect(discover(server, AUTH, fetch)).rejects.toMatchObject({ status: 500 });
      expect(calls.map((call) => call.url)).toEqual(['http://localhost:4173/caldav/']);
    }
  });

  it('fails when the answer names no principal', async () => {
    const fetch = async () => new Response('<html>Welcome</html>');
    await expect(discover(BASE, AUTH, fetch)).rejects.toThrow('current-user-principal');
  });
});

describe('the hosts that get the password', () => {
  const ICLOUD = 'https://caldav.icloud.com';
  const FOREIGN: [server: string, origin: string][] = [
    [ICLOUD, 'https://evil.test'],
    [ICLOUD, 'http://p01-caldav.icloud.com'],
    [ICLOUD, 'http://caldav.icloud.com'],
    [ICLOUD, 'https://evilicloud.com'],
    [ICLOUD, 'https://icloud.com.evil.test'],
    ['https://evilicloud.com', 'https://p01-caldav.icloud.com'],
    ['https://dav.example.co.uk', 'https://evil.co.uk'],
    ['http://localhost:4173', 'http://localhost:9999'],
  ];

  it.each(FOREIGN)('with server %s, never include %s', async (server, origin) => {
    const refused = { name: 'UntrustedHostError', message: new UntrustedHostError().message };

    const viaPrincipal = caldavServer({ principal: `${origin}/123/principal/` });
    await expect(discover(server, AUTH, viaPrincipal.fetch)).rejects.toMatchObject(refused);
    expect(viaPrincipal.calls.map((call) => call.url)).toEqual([`${server}/`]);

    const viaHome = caldavServer({ home: `${origin}/123/calendars/` });
    await expect(discover(server, AUTH, viaHome.fetch)).rejects.toMatchObject(refused);
    expect(viaHome.calls.map((call) => call.url)).toEqual([`${server}/`, `${server}/123/principal/`]);

    const viaPut = caldavServer();
    await expect(putTodo(`${origin}/1/a.ics`, server, AUTH, '', viaPut.fetch)).rejects.toMatchObject(refused);
    expect(viaPut.calls).toEqual([]);
  });

  it('include the hosts iCloud hands out', async () => {
    const { fetch, calls } = caldavServer();
    await putTodo('https://p01-caldav.icloud.com/1/a.ics', ICLOUD, AUTH, '', fetch);
    expect(calls).toHaveLength(1);
  });

  it.each(['http://caldav.example/', 'http://caldav.icloud.com', 'http://localhost.evil.test/'])(
    'never include %s, which would get it in clear text',
    async (server) => {
      const refused = { name: 'InsecureServerError', message: new InsecureServerError().message };
      const { fetch, calls } = caldavServer();
      await expect(discover(server, AUTH, fetch)).rejects.toMatchObject(refused);
      await expect(putTodo(new URL('/1/a.ics', server).href, server, AUTH, '', fetch)).rejects.toMatchObject(refused);
      expect(calls).toEqual([]);
    },
  );

  it.each(['http://localhost:4173/caldav/', 'http://127.0.0.1:4173/caldav/', 'https://caldav.example/'])(
    'include the configured server %s',
    async (server) => {
      const { fetch, calls } = caldavServer();
      await putTodo(`${server}a.ics`, server, AUTH, '', fetch);
      expect(calls).toHaveLength(1);
    },
  );

  it('include a local server through all of discovery', async () => {
    const { fetch, calls } = caldavServer({ home: '/123/calendars/' });
    await expect(discover('http://localhost:4173', AUTH, fetch)).resolves.toHaveLength(2);
    expect(calls).toHaveLength(3);
  });
});

describe('putTodo', () => {
  const href = 'https://caldav.icloud.com/1/work/t2tm-1.ics';

  it.each([201, 204])('creates the item, never overwriting (%i)', async (putStatus) => {
    const { fetch, calls } = caldavServer({ putStatus });
    await expect(putTodo(href, BASE, AUTH, 'BEGIN:VCALENDAR', fetch)).resolves.toBeUndefined();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: href, method: 'PUT', body: 'BEGIN:VCALENDAR', redirect: 'error' });
    expect(Object.fromEntries(calls[0]!.headers)).toEqual({
      authorization: AUTH,
      'content-type': 'text/calendar; charset=utf-8',
      'if-none-match': '*',
    });
  });

  it('throws the status otherwise, naming only it and the method', async () => {
    const { fetch } = caldavServer({ putStatus: 412 });
    const error = await putTodo(href, BASE, AUTH, '', fetch).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CalDavError);
    expect(error).toMatchObject({ status: 412, message: 'CalDAV PUT failed with status 412.' });
  });
});
