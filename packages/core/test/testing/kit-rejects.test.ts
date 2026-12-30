import { describe, expect, test } from 'vitest';
import type { TicketSource } from '../../src/contracts/source';
import type { TaskSink } from '../../src/contracts/sink';
import type { TaskDraft } from '../../src/domain/task';
import { deliver } from '../../src/engine/deliver';
import { fakeSink, fakeSinkFixtures, fakeSource, PurityViolation, withThrowingGlobals } from '../../testing';

const url = 'https://fake.test/t/ABC-1';

const impureSource: TicketSource = {
  ...fakeSource,
  id: 'impure',
  page: {
    ...fakeSource.page,
    detect: (u) => {
      void fetch(u);
      return null;
    },
  },
};

describe('withThrowingGlobals', () => {
  test('rejects a detect that calls fetch', () => {
    expect(() => withThrowingGlobals(['fetch'], () => impureSource.page.detect(url, []))).toThrow(
      PurityViolation,
    );
  });

  test('names the global that was touched', () => {
    expect(() => withThrowingGlobals(['chrome'], () => Reflect.get(globalThis, 'chrome').runtime)).toThrow(
      'pure code touched global "chrome"',
    );
  });

  test('restores after a sync call, including one that throws', () => {
    const original = globalThis.fetch;
    withThrowingGlobals(['fetch', 'chrome'], () => undefined);
    expect(() => withThrowingGlobals(['fetch', 'chrome'], () => impureSource.page.detect(url, []))).toThrow(
      PurityViolation,
    );
    expect(globalThis.fetch).toBe(original);
    expect('chrome' in globalThis).toBe(false);
  });

  test('rejects an async fn that touches a global, then restores it', async () => {
    const original = globalThis.fetch;
    const result = withThrowingGlobals(['fetch'], async () => {
      await Promise.resolve();
      await fetch(url);
    });
    await expect(result).rejects.toThrow(PurityViolation);
    expect(globalThis.fetch).toBe(original);
  });
});

describe('deliver', () => {
  test('rejects a sink that returns created from a url-scheme account', async () => {
    const lying: TaskSink = { ...fakeSink, send: async () => ({ kind: 'created' }) };
    const account = fakeSinkFixtures.accounts.find((a) => a.settings.channel === 'url');
    const draft: TaskDraft = { title: 'T', note: '', url, tags: [], flagged: false };

    const result = await deliver(lying, draft, account!, {
      fetch: async () => new Response('{}'),
      credential: async () => null,
    });

    expect(result).toMatchObject({ kind: 'error', retryable: false });
  });
});
