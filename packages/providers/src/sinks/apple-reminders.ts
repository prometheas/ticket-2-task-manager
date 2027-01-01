import type { SendResult, SinkAccount, SinkContext, TaskDraft, TaskSink, VerifyResult } from '@t2tm/core';
import {
  basicAuth,
  CalDavError,
  type CalDavList,
  discover,
  InsecureServerError,
  putTodo,
  UntrustedHostError,
} from './caldav';
import { qs } from './url-scheme';
import { vtodo } from './vtodo';

export const DEFAULT_SHORTCUT = 'Add Reminder from Ticket';
export const DEFAULT_SERVER = 'https://caldav.icloud.com';

const REJECTED = 'Apple Account or app-specific password rejected.';
const LIST_REFUSED = 'Reminders refused the new item in that list (403). Try another list.';
const UNEXPECTED = 'The CalDAV server could not be reached or gave an unexpected answer.';
const NO_LISTS =
  'Signed in, but no reminder lists are reachable over CalDAV. Upgraded iCloud Reminders may not be exposed; use the Shortcut channel.';
const ALL_LEGACY =
  'Signed in, but every reminder list reachable over CalDAV is a legacy copy of an upgraded list. Use the Shortcut channel.';
const NEVER_SHOWS = 'never show in the Reminders app. Use the Shortcut channel.';

/** iCloud names the CalDAV copy of an upgraded list with a trailing warning sign. */
const LEGACY_LIST = /\s*\u26A0\uFE0F?$/;

/** What the Shortcut reads; the recipe depends on these keys. */
export interface ReminderPayload {
  title: string;
  notes: string;
  /** ISO date, `YYYY-MM-DD`. */
  due?: string;
  list?: string;
  flagged: boolean;
  url: string;
  tags: string[];
}

type Failure = Extract<SendResult, { kind: 'error' }>;

const usesCalDav = (account: SinkAccount) => account.settings.channel === 'caldav';
const shortcutName = (account: SinkAccount) => account.settings.shortcut?.trim() || DEFAULT_SHORTCUT;
const listNames = (lists: CalDavList[]) => lists.map((list) => list.name).join(', ');
const isLegacy = (list: CalDavList) => LEGACY_LIST.test(list.name);
const counted = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function failure(message: string, retryable = false): Failure {
  return { kind: 'error', retryable, message };
}

function listName(draft: TaskDraft, defaultList?: string): string | undefined {
  return draft.project?.trim() || defaultList?.trim() || undefined;
}

export function reminderPayload(draft: TaskDraft, defaultList?: string): ReminderPayload {
  const list = listName(draft, defaultList);
  return {
    title: draft.title,
    notes: draft.note,
    ...(draft.dueDate && { due: draft.dueDate }),
    ...(list && { list }),
    flagged: draft.flagged,
    url: draft.url,
    tags: draft.tags,
  };
}

/** Other errors keep their text out: a network error may quote the request. */
function toFailure(error: unknown): Failure {
  if (error instanceof UntrustedHostError || error instanceof InsecureServerError) {
    return failure(error.message);
  }
  if (!(error instanceof CalDavError)) return failure(UNEXPECTED, true);
  if (error.status === 401 || error.status === 403) return failure(REJECTED);
  return failure(error.message, true);
}

interface Connection {
  kind: 'connected';
  server: string;
  auth: string;
  lists: CalDavList[];
  /** Lists a reminder can be written to. */
  usable: CalDavList[];
  /** Copies of upgraded lists, which the Reminders app never shows. */
  legacy: CalDavList[];
}

/** Signs in and finds the reminder lists, or says why it cannot. */
async function connect(
  account: SinkAccount,
  ctx: SinkContext,
): Promise<Failure | Connection> {
  const appleId = account.settings.appleId?.trim();
  if (!appleId) return failure(`${account.label} has no Apple Account email.`);
  // A storage failure is reported, not thrown: send and verify always answer with a result.
  const password = await ctx.credential('appPassword').catch(() => undefined);
  if (password === undefined) {
    return failure(`${account.label}: could not read the saved App-specific password.`, true);
  }
  if (!password) return failure(`${account.label} is missing its App-specific password.`);

  const server = account.settings.server?.trim() || DEFAULT_SERVER;
  const auth = basicAuth(appleId, password);
  try {
    const lists = await discover(server, auth, ctx.fetch);
    if (!lists.length) return failure(NO_LISTS);
    const usable = lists.filter((list) => !isLegacy(list));
    const legacy = lists.filter(isLegacy);
    return { kind: 'connected', server, auth, lists, usable, legacy };
  } catch (error) {
    return toFailure(error);
  }
}

async function sendOverCalDav(draft: TaskDraft, account: SinkAccount, ctx: SinkContext): Promise<SendResult> {
  const connection = await connect(account, ctx);
  if (connection.kind === 'error') return connection;
  const { server, auth, usable, legacy } = connection;

  if (!usable.length) return failure(ALL_LEGACY);
  const wanted = listName(draft, account.settings.list);
  if (legacy.some(({ name }) => name === wanted)) {
    return failure(`"${wanted}" is a legacy copy of an upgraded Reminders list; reminders created there ${NEVER_SHOWS}`);
  }
  const list = wanted ? usable.find(({ name }) => name === wanted) : usable[0];
  if (!list) return failure(`No reminder list named "${wanted}". Lists: ${listNames(usable)}.`);

  const uid = `t2tm-${crypto.randomUUID()}`;
  const collection = list.href.endsWith('/') ? list.href : `${list.href}/`;
  try {
    const body = vtodo(draft, { uid, now: new Date() });
    await putTodo(`${collection}${uid}.ics`, server, auth, body, ctx.fetch);
  } catch (error) {
    // Discovery just accepted the password, so this is about the list, which may be read-only.
    if (error instanceof CalDavError && error.status === 403) return failure(LIST_REFUSED);
    return toFailure(error);
  }
  return { kind: 'created', id: uid };
}

async function verifyCalDav(account: SinkAccount, ctx: SinkContext): Promise<VerifyResult> {
  const connection = await connect(account, ctx);
  if (connection.kind === 'error') return { ok: false, message: connection.message };
  const { lists, usable, legacy } = connection;
  const found = (some: CalDavList[]) =>
    `Found ${counted(some.length, 'reminder list', 'reminder lists')}`;
  if (!usable.length) {
    const copies = 'all legacy copies of upgraded Reminders';
    return {
      ok: false,
      message: `${found(lists)}, ${copies}: ${listNames(legacy)}. Reminders created there ${NEVER_SHOWS}`,
    };
  }
  const skipped = legacy.length
    ? ` Skipped ${counted(legacy.length, 'legacy copy', 'legacy copies')} of upgraded Reminders: ${listNames(legacy)}.`
    : '';
  return { ok: true, message: `${found(usable)}: ${listNames(usable)}.${skipped}` };
}

/**
 * Reminders has no add URL, so one channel hands JSON to a Shortcut the user builds. The other
 * writes to iCloud over CalDAV, which may not reach upgraded lists; `verify` tells per account.
 */
export const appleReminders: TaskSink = {
  id: 'apple-reminders',
  name: 'Apple Reminders',
  hosts: ['https://caldav.icloud.com/*', 'https://*.icloud.com/*', 'http://localhost/*', 'http://127.0.0.1/*'],
  settings: [
    {
      key: 'channel',
      label: 'Delivery',
      kind: 'select',
      required: true,
      options: [
        { value: 'shortcut', label: 'Shortcut (Reminders on this device)' },
        { value: 'caldav', label: 'iCloud CalDAV (app-specific password)' },
      ],
    },
    {
      key: 'shortcut',
      label: 'Shortcut name',
      kind: 'text',
      placeholder: DEFAULT_SHORTCUT,
      help: 'Only for Shortcut delivery. Build the Shortcut from the recipe in docs/PROVIDERS.md.',
    },
    {
      key: 'list',
      label: 'Default list',
      kind: 'text',
      help: 'Optional. Only for iCloud CalDAV delivery, when the task names no list. The Shortcut recipe files into the list picked inside the Shortcut.',
    },
    {
      key: 'server',
      label: 'CalDAV server',
      kind: 'url',
      placeholder: DEFAULT_SERVER,
      help: 'iCloud only for now; leave blank.',
    },
    {
      key: 'appleId',
      label: 'Apple Account email',
      kind: 'email',
      help: 'Only for iCloud CalDAV delivery.',
    },
    {
      key: 'appPassword',
      label: 'App-specific password',
      kind: 'secret',
      help: 'Only for iCloud CalDAV delivery. It gives access to Calendar, Contacts and Mail for the whole Apple Account, and is stored unencrypted on this device. Create or revoke it at account.apple.com, under Sign-In and Security.',
    },
  ],
  capabilities: {
    note: {},
    url: 'field',
    dueDate: { time: false },
    tags: { shape: 'list' },
    project: { shape: 'free-text' },
    flag: true,
    priority: false,
  },
  delivery: (account) => (usesCalDav(account) ? 'api' : 'url-scheme'),
  async send(draft, account, ctx) {
    if (usesCalDav(account)) return sendOverCalDav(draft, account, ctx);
    const query = qs({
      name: shortcutName(account),
      input: 'text',
      text: JSON.stringify(reminderPayload(draft, account.settings.list)),
    });
    return { kind: 'open-url', url: `shortcuts://run-shortcut?${query}` };
  },
  async verify(account, ctx) {
    if (usesCalDav(account)) return verifyCalDav(account, ctx);
    return {
      ok: true,
      message: `Runs the "${shortcutName(account)}" Shortcut when you send. Build it from the recipe in docs/PROVIDERS.md.`,
    };
  },
};
