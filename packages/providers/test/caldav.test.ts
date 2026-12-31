import { describe, expect, it } from 'vitest';
import { basicAuth, CalDavError, discover, parseHrefs, parseLists, putTodo } from '../src/sinks/caldav';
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

describe('putTodo', () => {
  const href = 'https://caldav.icloud.com/1/work/t2tm-1.ics';

  it.each([201, 204])('creates the item, never overwriting (%i)', async (putStatus) => {
    const { fetch, calls } = caldavServer({ putStatus });
    await expect(putTodo(href, AUTH, 'BEGIN:VCALENDAR', fetch)).resolves.toBeUndefined();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: href, method: 'PUT', body: 'BEGIN:VCALENDAR' });
    expect(Object.fromEntries(calls[0]!.headers)).toEqual({
      authorization: AUTH,
      'content-type': 'text/calendar; charset=utf-8',
      'if-none-match': '*',
    });
  });

  it('throws the status otherwise, naming only it and the method', async () => {
    const { fetch } = caldavServer({ putStatus: 412 });
    const error = await putTodo(href, AUTH, '', fetch).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CalDavError);
    expect(error).toMatchObject({ status: 412, message: 'CalDAV PUT failed with status 412.' });
  });
});
