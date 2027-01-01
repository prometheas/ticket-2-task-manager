// Fake CalDAV server under /caldav/: discovery for two reminder lists, and PUT into them.
// Any credentials will do, but there must be some. Items live in memory until the server stops.
import { send } from './respond.mjs';

/** List href to its stored items. */
const lists = new Map([
  ['/caldav/home/reminders/', []],
  ['/caldav/home/work/', []],
]);

const multistatus = (...responses) => `<?xml version="1.0" encoding="utf-8"?>
<D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">${responses.join('')}</D:multistatus>`;

const response = (href, prop) => `<D:response><D:href>${href}</D:href><D:propstat><D:prop>${prop}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;

const collection = (href, name, component) => response(href, `<D:displayname>${name}</D:displayname><C:supported-calendar-component-set><C:comp name="${component}"/></C:supported-calendar-component-set>`);

// The three discovery steps: root, principal, calendar home.
const discovery = {
  '/caldav/': multistatus(response('/caldav/', '<D:current-user-principal><D:href>/caldav/principal/</D:href></D:current-user-principal>')),
  '/caldav/principal/': multistatus(response('/caldav/principal/', '<C:calendar-home-set><D:href>/caldav/home/</D:href></C:calendar-home-set>')),
  // The VEVENT calendar is there for the client to filter out.
  '/caldav/home/': multistatus(
    collection('/caldav/home/reminders/', 'Reminders', 'VTODO'),
    collection('/caldav/home/work/', 'Work', 'VTODO'),
    collection('/caldav/home/calendar/', 'Calendar', 'VEVENT'),
  ),
};

export function handle(url, req, res) {
  const path = url.pathname;
  if (!path.startsWith('/caldav/')) return false;
  if (!req.headers.authorization) return send(res, 401, 'text/plain', 'unauthorized', { 'www-authenticate': 'Basic realm="Demo CalDAV"' });
  if (req.method === 'PROPFIND' && Object.hasOwn(discovery, path)) return send(res, 207, 'application/xml; charset=utf-8', discovery[path]);
  if (req.method === 'GET' && lists.has(path)) return send(res, 200, 'application/json', JSON.stringify({ items: lists.get(path) }));
  const items = lists.get(path.slice(0, path.lastIndexOf('/') + 1));
  if (req.method === 'PUT' && items && path.endsWith('.ics')) {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      items.push({ href: path, body: Buffer.concat(chunks).toString('utf8') });
      send(res, 201, 'text/plain', '');
    });
    return true;
  }
  return false;
}
