import { describe, expect, it, vi } from 'vitest';
import type { TaskSink } from '../src/contracts/sink';
import type { SinkAccount } from '../src/domain/account';
import type { TaskDraft } from '../src/domain/task';
import { deliver, shapeDraft } from '../src/engine/deliver';
import { itIsRenderable } from './common';

export interface SinkFixtures {
  accounts: SinkAccount[];
  drafts?: TaskDraft[];
  fetch?: typeof fetch;
}

/** Every field filled, so that anything a sink cannot take has something to strip. */
const MAXIMAL_DRAFT: TaskDraft = {
  title: 'Fix the login redirect',
  note: 'Steps to reproduce the problem. '.repeat(200),
  url: 'https://fake.test/t/ABC-1',
  dueDate: '2027-01-15',
  tags: ['work', 'bug', 'auth'],
  project: 'Inbox',
  flagged: true,
  priority: 'high',
};

export function sinkContract(sink: TaskSink, fx: SinkFixtures): void {
  const ctx = {
    fetch: fx.fetch ?? (async () => new Response('{}')),
    credential: async () => null,
  };
  const caps = sink.capabilities;

  describe(sink.id, () => {
    it('has accounts and drafts to check', () => {
      expect(fx.accounts.length).toBeGreaterThan(0);
      if (fx.drafts) expect(fx.drafts.length).toBeGreaterThan(0);
    });

    for (const account of fx.accounts) {
      (fx.drafts ?? [MAXIMAL_DRAFT]).forEach((draft, i) => {
        it(`sends only what it declares and answers as its delivery (${account.id}, draft ${i})`, async () => {
          // `deliver` turns a throwing `send` into a retryable error, so record the throw on the way past.
          let thrown: { error: unknown } | undefined;
          const send = vi.fn(async (...args: Parameters<TaskSink['send']>) => {
            try {
              return await sink.send(...args);
            } catch (error) {
              thrown = { error };
              throw error;
            }
          });

          const result = await deliver({ ...sink, send }, draft, account, ctx);

          expect(thrown?.error, `${sink.id} send() threw`).toBeUndefined();
          if (result.kind === 'error') expect(result.message).not.toMatch(/^contract violation:/);

          expect(send).toHaveBeenCalledTimes(1);
          const sent = send.mock.calls[0]![0];
          expect(sent).toEqual(shapeDraft(draft, caps));
          if (caps.url !== 'field') expect(sent.url).toBe('');
          if (caps.tags && caps.tags.shape === 'single') expect(sent.tags.length).toBeLessThanOrEqual(1);
          if (caps.dueDate === false) expect(sent).not.toHaveProperty('dueDate');
          if (caps.project === false) expect(sent).not.toHaveProperty('project');
          if (caps.priority === false) expect(sent).not.toHaveProperty('priority');
          if (caps.flag === false) expect(sent.flagged).toBe(false);
          if (caps.note === false && caps.url !== 'in-note') expect(sent.note).toBe('');
        });
      });

      if (sink.verify) {
        it(`verifies an account (${account.id})`, async () => {
          expect(await sink.verify!(account, ctx)).toEqual({
            ok: expect.any(Boolean),
            message: expect.any(String),
          });
        });
      }
    }

    it('keeps secrets out of account settings', () => {
      const secrets = sink.settings.filter((f) => f.kind === 'secret').map((f) => f.key);
      for (const account of fx.accounts) {
        const leaked = Object.keys(account.settings).filter((key) => secrets.includes(key));
        expect(leaked, account.id).toEqual([]);
      }
    });

    itIsRenderable(sink);
  });
}
