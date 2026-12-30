import { deliver, type SinkAccount, type SinkContext, type TaskDraft } from '@t2tm/core';
import { describe, expect, it } from 'vitest';
import { omnifocus } from '../src/sinks/omnifocus';
import { qs } from '../src/sinks/url-scheme';

const ctx: SinkContext = {
  fetch: async () => {
    throw new Error('the sink must not use the network');
  },
  credential: async () => null,
};

function account(settings: Record<string, string>): SinkAccount {
  return {
    id: 'of-1',
    sinkId: 'omnifocus',
    label: 'My OmniFocus',
    credentials: {},
    settings,
    defaults: {},
    createdAt: '2026-12-30T00:00:00.000Z',
  };
}

const urlAccount = account({ channel: 'url' });
const maildropAccount = account({ channel: 'maildrop', maildrop: 'me.abc@sync.omnigroup.com' });

const draft: TaskDraft = {
  title: 'Fix login & redirect',
  note: 'Line one\nLine two?',
  url: '',
  dueDate: '2027-01-15',
  tags: ['work'],
  project: 'Inbox Zero',
  flagged: true,
};

async function openUrl(d: TaskDraft, a: SinkAccount): Promise<string> {
  const result = await omnifocus.send(d, a, ctx);
  if (result.kind !== 'open-url') throw new Error(`expected open-url, got ${result.kind}`);
  return result.url;
}

/** Decodes with `decodeURIComponent` only, so a `+` for a space would show up. */
function params(url: string): Record<string, string> {
  const query = url.slice(url.indexOf('?') + 1);
  return Object.fromEntries(
    query.split('&').map((pair) => pair.split('=').map(decodeURIComponent) as [string, string]),
  );
}

describe('omnifocus delivery', () => {
  it('follows the account channel, defaulting to the URL scheme', () => {
    expect(omnifocus.delivery(urlAccount)).toBe('url-scheme');
    expect(omnifocus.delivery(maildropAccount)).toBe('mail');
    expect(omnifocus.delivery(account({}))).toBe('url-scheme');
  });
});

describe('omnifocus send over the URL scheme', () => {
  it('builds an add URL from the draft', async () => {
    const url = await openUrl(draft, urlAccount);
    expect(url.startsWith('omnifocus:///add?')).toBe(true);
    expect(params(url)).toEqual({
      name: 'Fix login & redirect',
      note: 'Line one\nLine two?',
      project: 'Inbox Zero',
      context: 'work',
      due: '2027-01-15',
      flag: 'true',
      autosave: 'true',
    });
  });

  it('leaves out what the draft does not have', async () => {
    const bare: TaskDraft = { title: 'T', note: '', url: '', tags: [], flagged: false };
    expect(params(await openUrl(bare, urlAccount))).toEqual({ name: 'T', autosave: 'true' });
  });
});

describe('omnifocus send over Mail Drop', () => {
  it('builds a mailto URL with the title as subject and the note as body', async () => {
    const url = await openUrl({ ...draft, tags: [] }, maildropAccount);
    expect(url.startsWith('mailto:me.abc%40sync.omnigroup.com?')).toBe(true);
    expect(params(url)).toEqual({ subject: 'Fix login & redirect', body: 'Line one\nLine two?' });
  });

  it('ends the body with the tags', async () => {
    const url = await openUrl({ ...draft, tags: ['a', 'b'] }, maildropAccount);
    expect(params(url).body).toBe('Line one\nLine two?\n\nTags: a, b');
  });

  it.each([
    { channel: 'maildrop', maildrop: '' },
    { channel: 'maildrop', maildrop: '  \t ' },
    { channel: 'maildrop' },
  ] as Record<string, string>[])(
    'fails without retry when the address is missing (%o)',
    async (settings) => {
      const result = await omnifocus.send(draft, account(settings), ctx);
      expect(result).toEqual({
        kind: 'error',
        retryable: false,
        message: expect.stringContaining('My OmniFocus'),
      });
    },
  );
});

describe('omnifocus through deliver', () => {
  async function delivered(a: SinkAccount): Promise<Record<string, string>> {
    const result = await deliver(omnifocus, { ...draft, tags: ['a', 'b'] }, a, ctx);
    if (result.kind !== 'open-url') throw new Error(`expected open-url, got ${result.kind}`);
    return params(result.url);
  }

  it('sends several tags to the URL scheme as a comma-separated context', async () => {
    expect((await delivered(urlAccount)).context).toBe('a,b');
  });

  it('lists several tags on the Mail Drop body', async () => {
    expect((await delivered(maildropAccount)).body).toMatch(/\n\nTags: a, b$/);
  });
});

describe('qs', () => {
  it('drops empty and false values and encodes the rest', () => {
    expect(qs({ a: 'x y', b: undefined, c: '', d: true, e: false })).toBe('a=x%20y&d=true');
  });
});
