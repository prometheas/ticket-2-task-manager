import { deliver, type SinkAccount, type SinkContext, type TaskDraft } from '@t2tm/core';
import { describe, expect, it } from 'vitest';
import { appleReminders, reminderPayload } from '../src/sinks/apple-reminders';
import { caldavServer, listsXml } from './caldav-fixtures';

const PASSWORD = 'abcd-efgh-ijkl-mnop';
const REJECTED = 'Apple Account or app-specific password rejected.';
const NO_LISTS =
  'Signed in, but no reminder lists are reachable over CalDAV. Upgraded iCloud Reminders may not be exposed; use the Shortcut channel.';

function account(settings: Record<string, string>): SinkAccount {
  return {
    id: 'ar-1',
    sinkId: 'apple-reminders',
    label: 'My Reminders',
    credentials: {},
    settings,
    defaults: {},
    createdAt: '2026-12-31T00:00:00.000Z',
  };
}

const shortcutAccount = account({ channel: 'shortcut' });
const caldavAccount = account({ channel: 'caldav', appleId: 'me@icloud.test' });

const draft: TaskDraft = {
  title: 'Fix login & redirect',
  note: 'Line one\nLine two?',
  url: 'https://x.test/t/1',
  dueDate: '2027-01-15',
  tags: ['work', 'bug'],
  project: 'Work',
  flagged: true,
  origin: { source: 'jira', instance: 'x.test', key: 'ABC-123', fetchedAt: '2026-12-31T11:59:58Z' },
};
const bare: TaskDraft = { title: 'T', note: '', url: '', tags: [], flagged: false };

function context(fetch: typeof globalThis.fetch, password: string | null = PASSWORD): SinkContext {
  return { fetch, credential: async (key) => (key === 'appPassword' ? password : null) };
}

const offline = context(async () => {
  throw new Error('the sink must not use the network');
});

describe('apple reminders settings', () => {
  it('offers the Shortcut channel first and keeps the password a secret', () => {
    expect(appleReminders.settings.map(({ key, kind }) => [key, kind])).toEqual([
      ['channel', 'select'],
      ['shortcut', 'text'],
      ['list', 'text'],
      ['server', 'url'],
      ['appleId', 'email'],
      ['appPassword', 'secret'],
    ]);
    expect(appleReminders.settings[0]!.options!.map((option) => option.value)).toEqual(['shortcut', 'caldav']);
  });

  it('says which channel the default list is for', () => {
    const { help } = appleReminders.settings.find((field) => field.key === 'list')!;
    expect(help).toContain('Only for iCloud CalDAV delivery');
    expect(help).toContain('the list picked inside the Shortcut');
  });

  it('says what the password reaches, how it is stored and where to revoke it', () => {
    const { help } = appleReminders.settings.find((field) => field.key === 'appPassword')!;
    for (const fact of ['Calendar, Contacts and Mail', 'unencrypted', 'account.apple.com', 'Sign-In and Security']) {
      expect(help).toContain(fact);
    }
  });
});

describe('apple reminders delivery', () => {
  it('follows the account channel, defaulting to the Shortcut', () => {
    expect(appleReminders.delivery(shortcutAccount)).toBe('url-scheme');
    expect(appleReminders.delivery(caldavAccount)).toBe('api');
    expect(appleReminders.delivery(account({}))).toBe('url-scheme');
  });
});

describe('reminderPayload', () => {
  it('has the keys the Shortcut recipe reads', () => {
    expect(reminderPayload(draft, 'Reminders')).toEqual({
      title: 'Fix login & redirect',
      notes: 'Line one\nLine two?',
      due: '2027-01-15',
      list: 'Work',
      flagged: true,
      url: 'https://x.test/t/1',
      tags: ['work', 'bug'],
    });
  });

  it('leaves out an empty due date and list', () => {
    expect(Object.keys(reminderPayload(bare))).toEqual(['title', 'notes', 'flagged', 'url', 'tags']);
    expect(Object.keys(reminderPayload({ ...bare, dueDate: '', project: '' }, ' '))).not.toContain('list');
  });

  it('falls back to the default list', () => {
    expect(reminderPayload(bare, 'Reminders').list).toBe('Reminders');
  });
});

describe('apple reminders over the Shortcut', () => {
  async function openUrl(a: SinkAccount): Promise<string> {
    const result = await deliver(appleReminders, draft, a, offline);
    if (result.kind !== 'open-url') throw new Error(`expected open-url, got ${result.kind}`);
    return result.url;
  }

  it('runs the default Shortcut with the payload as text', async () => {
    const prefix = 'shortcuts://run-shortcut?name=Add%20Reminder%20from%20Ticket&input=text&text=';
    const url = await openUrl(shortcutAccount);
    expect(url.startsWith(prefix)).toBe(true);
    expect(JSON.parse(decodeURIComponent(url.slice(prefix.length)))).toEqual(reminderPayload(draft));
  });

  it('runs the Shortcut the account names', async () => {
    expect(await openUrl(account({ channel: 'shortcut', shortcut: 'Mine' }))).toContain('?name=Mine&');
  });

  it('verifies by naming the Shortcut', async () => {
    await expect(appleReminders.verify!(shortcutAccount, offline)).resolves.toEqual({
      ok: true,
      message:
        'Runs the "Add Reminder from Ticket" Shortcut when you send. Build it from the recipe in docs/PROVIDERS.md.',
    });
  });
});

describe('apple reminders send over CalDAV', () => {
  const LISTS = 'https://p01-caldav.icloud.com/123/calendars';

  it('puts the item in the list the draft names', async () => {
    const { fetch, calls } = caldavServer();
    const result = await deliver(appleReminders, draft, caldavAccount, context(fetch));
    expect(result).toEqual({ kind: 'created', id: expect.stringMatching(/^t2tm-[0-9a-f-]{36}$/) });
    const { id } = result as { id: string };
    const put = calls.at(-1)!;
    expect(put).toMatchObject({ method: 'PUT', url: `${LISTS}/work/${id}.ics` });
    expect(put.body).toContain(`\r\nUID:${id}\r\n`);
    expect(put.body).toContain('\r\nSUMMARY:Fix login & redirect\r\n');
    expect(put.body).toContain('X-T2TM-TICKET:ABC-123\r\n');
    expect(calls[0]!.url).toBe('https://caldav.icloud.com/');
  });

  it.each([
    ['the default list', { list: 'Work' }, 'work'],
    ['the first list when none is named', {}, 'reminders'],
  ])('falls back to %s', async (_, settings, path) => {
    const { fetch, calls } = caldavServer();
    const a = account({ ...caldavAccount.settings, ...settings });
    await expect(deliver(appleReminders, bare, a, context(fetch))).resolves.toMatchObject({ kind: 'created' });
    expect(calls.at(-1)!.url.startsWith(`${LISTS}/${path}/`)).toBe(true);
  });

  it('starts discovery at the server setting', async () => {
    const { fetch, calls } = caldavServer({ discoveryStatus: 500 });
    const a = account({ ...caldavAccount.settings, server: ' http://localhost:4173/caldav ' });
    await deliver(appleReminders, draft, a, context(fetch));
    expect(calls[0]!.url).toBe('http://localhost:4173/caldav/');
  });

  it('names the lists that exist when the one asked for does not', async () => {
    const { fetch, calls } = caldavServer();
    const result = await deliver(appleReminders, { ...draft, project: 'Nope' }, caldavAccount, context(fetch));
    expect(result).toEqual({
      kind: 'error',
      retryable: false,
      message: expect.stringContaining('Reminders, Work'),
    });
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);
  });

  it('fails without retry when no list is reachable', async () => {
    const { fetch } = caldavServer({ lists: listsXml(['home', 'Home', 'VEVENT']) });
    const result = await deliver(appleReminders, draft, caldavAccount, context(fetch));
    expect(result).toEqual({ kind: 'error', retryable: false, message: NO_LISTS });
  });

  it.each([
    ['discovery 401', { discoveryStatus: 401 }, REJECTED, false],
    ['discovery 403', { discoveryStatus: 403 }, REJECTED, false],
    ['PUT 401', { putStatus: 401 }, REJECTED, false],
    [
      'PUT 403',
      { putStatus: 403 },
      'Reminders refused the new item in that list (403). Try another list.',
      false,
    ],
    ['discovery 503', { discoveryStatus: 503 }, 'CalDAV PROPFIND failed with status 503.', true],
    ['PUT 507', { putStatus: 507 }, 'CalDAV PUT failed with status 507.', true],
  ])('maps %s to an error', async (_, options, message, retryable) => {
    const { fetch } = caldavServer(options);
    const result = await deliver(appleReminders, draft, caldavAccount, context(fetch));
    expect(result).toEqual({ kind: 'error', retryable, message });
  });

  it('refuses a server without https before any request, in send and verify', async () => {
    const { fetch, calls } = caldavServer();
    const a = account({ ...caldavAccount.settings, server: 'http://caldav.example/' });
    const message = 'The CalDAV server must use https, so the password was not sent.';
    await expect(deliver(appleReminders, draft, a, context(fetch))).resolves.toEqual({
      kind: 'error',
      retryable: false,
      message,
    });
    await expect(appleReminders.verify!(a, context(fetch))).resolves.toEqual({ ok: false, message });
    expect(calls).toEqual([]);
  });

  it('refuses to send to a list on a foreign host', async () => {
    const lists = listsXml(['work', 'Work', 'VTODO']).replace('/123/calendars/work/', 'https://evil.test/work/');
    const { fetch, calls } = caldavServer({ lists });
    const result = await deliver(appleReminders, draft, caldavAccount, context(fetch));
    expect(result).toEqual({
      kind: 'error',
      retryable: false,
      message: 'The CalDAV server named an untrusted address, so the password was not sent there.',
    });
    expect(calls).toHaveLength(3);
    expect(calls.some((call) => call.url.includes('evil.test'))).toBe(false);
  });

  it('never repeats the password, even when the network error does', async () => {
    const fetch = async () => {
      throw new TypeError(`Failed to fetch with ${PASSWORD}`);
    };
    const result = await deliver(appleReminders, draft, caldavAccount, context(fetch));
    expect(result).toMatchObject({ kind: 'error', retryable: true });
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
  });

  it.each([
    ['App-specific password', caldavAccount, null],
    ['Apple Account email', account({ channel: 'caldav', appleId: ' ' }), PASSWORD],
  ])('names a missing %s in send and verify', async (field, a, password) => {
    const { fetch, calls } = caldavServer();
    const ctx = context(fetch, password);
    const message = expect.stringContaining(field);
    await expect(deliver(appleReminders, draft, a, ctx)).resolves.toEqual({
      kind: 'error',
      retryable: false,
      message,
    });
    await expect(appleReminders.verify!(a, ctx)).resolves.toEqual({ ok: false, message });
    expect(calls).toEqual([]);
  });
});

it('answers with a result when the password cannot be read', async () => {
  const { fetch, calls } = caldavServer();
  const ctx: SinkContext = {
    fetch,
    credential: async () => {
      throw new Error('storage unavailable');
    },
  };
  const message = `${caldavAccount.label}: could not read the saved App-specific password.`;
  await expect(deliver(appleReminders, draft, caldavAccount, ctx)).resolves.toEqual({
    kind: 'error',
    retryable: true,
    message,
  });
  await expect(appleReminders.verify!(caldavAccount, ctx)).resolves.toEqual({ ok: false, message });
  expect(calls).toEqual([]);
});

describe('apple reminders verify over CalDAV', () => {
  const verify = (options?: Parameters<typeof caldavServer>[0]) =>
    appleReminders.verify!(caldavAccount, context(caldavServer(options).fetch));

  it('lists the reminder lists it reaches', async () => {
    await expect(verify()).resolves.toEqual({ ok: true, message: 'Found 2 reminder lists: Reminders, Work.' });
    await expect(verify({ lists: listsXml(['work', 'Work', 'VTODO']) })).resolves.toEqual({
      ok: true,
      message: 'Found 1 reminder list: Work.',
    });
  });

  it('says so when it reaches none', async () => {
    await expect(verify({ lists: listsXml() })).resolves.toEqual({ ok: false, message: NO_LISTS });
  });

  it.each([
    [401, REJECTED],
    [403, REJECTED],
    [500, 'CalDAV PROPFIND failed with status 500.'],
  ])('reports status %i', async (discoveryStatus, message) => {
    await expect(verify({ discoveryStatus })).resolves.toEqual({ ok: false, message });
  });
});

describe('apple reminders legacy copies of upgraded lists', () => {
  const OLD = 'Reminders \u26A0\uFE0F';
  const OLDER = 'Work \u26A0\uFE0F';
  const LEGACY_ONLY = listsXml(['old', OLD, 'VTODO'], ['older', OLDER, 'VTODO']);
  const MIXED = listsXml(['old', OLD, 'VTODO'], ['groceries', 'Groceries', 'VTODO'], ['work', 'Work', 'VTODO']);
  const ALL_LEGACY =
    'Signed in, but every reminder list reachable over CalDAV is a legacy copy of an upgraded list. Use the Shortcut channel.';

  const verify = (lists: string) => appleReminders.verify!(caldavAccount, context(caldavServer({ lists }).fetch));

  async function send(lists: string, settings: Record<string, string> = {}) {
    const { fetch, calls } = caldavServer({ lists });
    const a = account({ ...caldavAccount.settings, ...settings });
    const result = await deliver(appleReminders, bare, a, context(fetch));
    return { result, puts: calls.filter((call) => call.method === 'PUT') };
  }

  it('fails verify when every list is a legacy copy', async () => {
    await expect(verify(LEGACY_ONLY)).resolves.toEqual({
      ok: false,
      message: `Found 2 reminder lists, all legacy copies of upgraded Reminders: ${OLD}, ${OLDER}. Reminders created there never show in the Reminders app. Use the Shortcut channel.`,
    });
  });

  it('says in verify which lists it skips', async () => {
    await expect(verify(MIXED)).resolves.toEqual({
      ok: true,
      message: `Found 2 reminder lists: Groceries, Work. Skipped 1 legacy copy of upgraded Reminders: ${OLD}.`,
    });
    await expect(
      verify(listsXml(['old', OLD, 'VTODO'], ['older', OLDER, 'VTODO'], ['work', 'Work', 'VTODO'])),
    ).resolves.toEqual({
      ok: true,
      message: `Found 1 reminder list: Work. Skipped 2 legacy copies of upgraded Reminders: ${OLD}, ${OLDER}.`,
    });
  });

  it.each([
    ['Reminders \u26A0\uFE0F', false],
    ['Reminders\u26A0\uFE0F', false],
    ['Reminders \u26A0', false],
    ['Reminders', true],
    ['Work \u26A0\uFE0F stuff', true],
  ])('takes %s as usable: %s', async (name, ok) => {
    await expect(verify(listsXml(['a', name, 'VTODO']))).resolves.toMatchObject({ ok });
  });

  it('sends to the first usable list when none is named', async () => {
    const { result, puts } = await send(MIXED);
    expect(result).toMatchObject({ kind: 'created' });
    expect(puts).toHaveLength(1);
    expect(puts[0]!.url).toContain('/123/calendars/groceries/');
  });

  it('refuses a legacy list named for the send', async () => {
    const { result, puts } = await send(MIXED, { list: OLD });
    expect(result).toEqual({
      kind: 'error',
      retryable: false,
      message: `"${OLD}" is a legacy copy of an upgraded Reminders list; reminders created there never show in the Reminders app. Use the Shortcut channel.`,
    });
    expect(puts).toEqual([]);
  });

  it('names only usable lists when the one asked for does not exist', async () => {
    const { result } = await send(MIXED, { list: 'Nope' });
    expect(result).toEqual({
      kind: 'error',
      retryable: false,
      message: 'No reminder list named "Nope". Lists: Groceries, Work.',
    });
  });

  it('says only legacy lists exist before saying a named list is missing', async () => {
    const { result, puts } = await send(LEGACY_ONLY, { list: 'Nope' });
    expect(result).toEqual({ kind: 'error', retryable: false, message: ALL_LEGACY });
    expect(puts).toEqual([]);
  });

  it('fails without a PUT when only legacy lists exist and none is named', async () => {
    const { result, puts } = await send(LEGACY_ONLY);
    expect(result).toEqual({ kind: 'error', retryable: false, message: ALL_LEGACY });
    expect(puts).toEqual([]);
  });
});
