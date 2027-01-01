import { describe, expect, test, vi } from 'vitest';
import type { SinkCapabilities } from '../../src/contracts/capabilities';
import type { Delivery, SendResult } from '../../src/contracts/results';
import type { SinkContext, TaskSink } from '../../src/contracts/sink';
import type { SinkAccount } from '../../src/domain/account';
import type { TaskDraft } from '../../src/domain/task';
import { deliver, shapeDraft } from '../../src/engine/deliver';

const fullCaps: SinkCapabilities = {
  note: {},
  url: 'field',
  dueDate: { time: true },
  tags: { shape: 'list' },
  project: { shape: 'free-text' },
  flag: true,
  priority: { levels: 4 },
};

const inNoteCaps: SinkCapabilities = {
  note: {},
  url: 'in-note',
  dueDate: { time: false },
  tags: { shape: 'list' },
  project: { shape: 'free-text' },
  flag: true,
  priority: false,
};

const stripAll: SinkCapabilities = {
  note: false,
  url: false,
  dueDate: false,
  tags: false,
  project: false,
  flag: false,
  priority: false,
};

const draft: TaskDraft = {
  title: 'Fix the bug',
  note: 'Steps to reproduce',
  url: 'https://example.com/T-1',
  dueDate: '2027-01-15',
  tags: ['work', 'bug'],
  project: 'Inbox',
  flagged: true,
  priority: 'high',
};

const account: SinkAccount = {
  id: 'acct-1',
  sinkId: 'fake',
  label: 'Fake',
  credentials: {},
  settings: {},
  defaults: {},
  createdAt: '2026-12-30T00:00:00Z',
};

const ctx: SinkContext = { fetch: vi.fn<typeof fetch>(), credential: async () => null };

function shape(caps: Partial<SinkCapabilities>, overrides: Partial<TaskDraft> = {}): TaskDraft {
  return shapeDraft({ ...draft, ...overrides }, { ...fullCaps, ...caps });
}

function makeSink(
  delivery: Delivery,
  send: TaskSink['send'],
  caps: Partial<SinkCapabilities> = {},
): TaskSink {
  return {
    id: 'fake',
    name: 'Fake',
    settings: [],
    capabilities: { ...fullCaps, ...caps },
    delivery: () => delivery,
    send,
  };
}

describe('shapeDraft', () => {
  test('passes everything through when the sink takes it all', () => {
    const result = shape({});
    expect(result).toEqual(draft);
    expect(result).not.toBe(draft);
    expect(result.tags).not.toBe(draft.tags);
  });

  test('note: false empties the note', () => {
    expect(shape({ note: false })).toEqual({ ...draft, note: '' });
  });

  test('note.maxLength truncates the note', () => {
    expect(shape({ note: { maxLength: 5 } })).toEqual({ ...draft, note: 'Steps' });
  });

  test("url: 'in-note' appends the url to the note and clears the field", () => {
    expect(shape({ url: 'in-note' })).toEqual({
      ...draft,
      note: 'Steps to reproduce\n\nhttps://example.com/T-1',
      url: '',
    });
  });

  test("url: 'in-note' truncates the note to leave room for the url within maxLength", () => {
    const result = shape({ note: { maxLength: 30 }, url: 'in-note' });
    expect(result.note.length).toBeLessThanOrEqual(30);
    expect(result).toEqual({ ...draft, note: `Steps\n\n${draft.url}`, url: '' });
  });

  test("url: 'in-note' drops the note and separator when only the url fits", () => {
    const maxLength = draft.url.length + 2;
    expect(shape({ note: { maxLength }, url: 'in-note' })).toEqual({
      ...draft,
      note: draft.url,
      url: '',
    });
  });

  test("url: 'in-note' cuts a url that alone exceeds maxLength", () => {
    expect(shape({ note: { maxLength: 10 }, url: 'in-note' })).toEqual({
      ...draft,
      note: 'https://ex',
      url: '',
    });
  });

  test("url: 'in-note' with an empty note yields just the url", () => {
    expect(shape({ url: 'in-note' }, { note: '' })).toEqual({ ...draft, note: draft.url, url: '' });
  });

  test("note: false with url: 'in-note' still carries the url in the note", () => {
    expect(shape({ note: false, url: 'in-note' })).toEqual({ ...draft, note: draft.url, url: '' });
  });

  test("url: 'in-note' does not append the url when the note already contains it", () => {
    const inNoteUrl = 'https://x/browse/A-1';
    const result = shapeDraft({ ...draft, note: `${inNoteUrl}\n\nbody`, url: inNoteUrl }, inNoteCaps);
    expect(result.note).toBe(`${inNoteUrl}\n\nbody`);
  });

  test("url: 'in-note' still appends the url when the note lacks it", () => {
    expect(shapeDraft({ ...draft, note: 'body', url: 'https://x/browse/A-1' }, inNoteCaps).note).toBe(
      'body\n\nhttps://x/browse/A-1',
    );
  });

  test("url: 'in-note' with an empty url leaves the note alone", () => {
    expect(shape({ url: 'in-note' }, { url: '' })).toEqual({ ...draft, url: '' });
  });

  test('url: false clears the url', () => {
    expect(shape({ url: false })).toEqual({ ...draft, url: '' });
  });

  test('dueDate: false removes the key', () => {
    const { dueDate: _, ...expected } = draft;
    expect(shape({ dueDate: false })).toStrictEqual(expected);
  });

  test('tags: false empties the tags', () => {
    expect(shape({ tags: false })).toEqual({ ...draft, tags: [] });
  });

  test("tags.shape 'single' joins with a comma by default", () => {
    expect(shape({ tags: { shape: 'single' } })).toEqual({ ...draft, tags: ['work, bug'] });
  });

  test("tags.shape 'single' uses the sink separator", () => {
    expect(shape({ tags: { shape: 'single', separator: ' ' } })).toEqual({
      ...draft,
      tags: ['work bug'],
    });
  });

  test("tags.shape 'single' leaves an empty list empty", () => {
    expect(shape({ tags: { shape: 'single' } }, { tags: [] })).toEqual({ ...draft, tags: [] });
  });

  test("tags.shape 'single' joins literally, without escaping the separator", () => {
    expect(shape({ tags: { shape: 'single' } }, { tags: ['a, b', 'c'] }).tags).toEqual(['a, b, c']);
  });

  test('project: false removes the key', () => {
    const { project: _, ...expected } = draft;
    expect(shape({ project: false })).toStrictEqual(expected);
  });

  test('flag: false unflags', () => {
    expect(shape({ flag: false })).toEqual({ ...draft, flagged: false });
  });

  test('priority: false removes the key', () => {
    const { priority: _, ...expected } = draft;
    expect(shape({ priority: false })).toStrictEqual(expected);
  });

  test('priority levels pass the draft priority through unchanged', () => {
    expect(shape({ priority: { levels: 3 } }, { priority: 'low' }).priority).toBe('low');
  });

  test('keeps the origin when it strips everything else', () => {
    const origin = { source: 'jira', instance: 'x.test', key: 'A-1', fetchedAt: '2026-01-01T00:00:00Z' };
    expect(shapeDraft({ ...draft, origin }, stripAll).origin).toEqual(origin);
  });

  test('never mutates the input', () => {
    const input = structuredClone(draft);
    shapeDraft(input, {
      note: { maxLength: 2 },
      url: 'in-note',
      dueDate: false,
      tags: { shape: 'single' },
      project: false,
      flag: false,
      priority: false,
    });
    expect(input).toStrictEqual(draft);
  });
});

describe('deliver', () => {
  test('sends the shaped draft, never the original', async () => {
    const send = vi.fn<TaskSink['send']>(async () => ({ kind: 'created' }));
    const input = structuredClone(draft);
    await deliver(makeSink('api', send, { flag: false, url: 'in-note' }), input, account, ctx);

    expect(send).toHaveBeenCalledExactlyOnceWith(
      { ...draft, flagged: false, note: 'Steps to reproduce\n\nhttps://example.com/T-1', url: '' },
      account,
      ctx,
    );
    expect(input).toStrictEqual(draft);
  });

  test.each<[Delivery, SendResult]>([
    ['api', { kind: 'created', id: '1', url: 'https://example.com/task/1' }],
    ['url-scheme', { kind: 'open-url', url: 'things:///add' }],
    ['mail', { kind: 'open-url', url: 'mailto:a@example.com' }],
    ['api', { kind: 'error', message: 'nope', retryable: false }],
    ['url-scheme', { kind: 'error', message: 'nope', retryable: true }],
    ['mail', { kind: 'error', message: 'nope', retryable: false }],
  ])('passes through a valid %s result %o', async (delivery, sent) => {
    const sink = makeSink(delivery, vi.fn<TaskSink['send']>(async () => sent));
    await expect(deliver(sink, draft, account, ctx)).resolves.toEqual(sent);
  });

  test.each<[Delivery, SendResult]>([
    ['url-scheme', { kind: 'created' }],
    ['mail', { kind: 'created' }],
    ['api', { kind: 'open-url', url: 'things:///add' }],
  ])('rejects a result that contradicts %s delivery: %o', async (delivery, sent) => {
    const sink = makeSink(delivery, vi.fn<TaskSink['send']>(async () => sent));
    await expect(deliver(sink, draft, account, ctx)).resolves.toEqual({
      kind: 'error',
      message: `contract violation: fake returned ${sent.kind} for ${delivery} delivery`,
      retryable: false,
    });
  });

  test.each<[unknown, string]>([
    [new Error('offline'), 'offline'],
    ['boom', 'boom'],
  ])('turns a rejected send (%s) into a retryable error', async (thrown, message) => {
    const sink = makeSink('api', vi.fn<TaskSink['send']>(() => Promise.reject(thrown)));
    await expect(deliver(sink, draft, account, ctx)).resolves.toEqual({
      kind: 'error',
      message,
      retryable: true,
    });
  });

  test('turns a throwing delivery() into a non-retryable error without sending', async () => {
    const send = vi.fn<TaskSink['send']>(async () => ({ kind: 'created' }));
    const sink: TaskSink = {
      ...makeSink('api', send),
      delivery: () => {
        throw new Error('bad account');
      },
    };

    await expect(deliver(sink, draft, account, ctx)).resolves.toEqual({
      kind: 'error',
      message: 'contract violation: fake delivery() threw: bad account',
      retryable: false,
    });
    expect(send).not.toHaveBeenCalled();
  });

  test.each([undefined, null, {}])(
    'turns a send that resolves %s into a non-retryable contract violation',
    async (value) => {
      const sink = makeSink('api', vi.fn<TaskSink['send']>(async () => value as unknown as SendResult));
      await expect(deliver(sink, draft, account, ctx)).resolves.toEqual({
        kind: 'error',
        message: 'contract violation: fake send() returned no result',
        retryable: false,
      });
    },
  );
});
