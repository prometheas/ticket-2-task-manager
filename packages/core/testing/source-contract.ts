/// <reference path="./jsdom.d.ts" />
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { hostRuleMatches } from '../src/contracts/hosts';
import type { Detected, TicketSource } from '../src/contracts/source';
import { TICKET_KEYS, type Ticket } from '../src/domain/ticket';
import { itIsRenderable } from './common';
import { PURITY_GLOBALS, withThrowingGlobals } from './purity';

export interface SourceFixtures {
  detect: { url: string; instances?: string[]; expect: Detected | null }[];
  page: { html: string; detected: Detected; expect: Partial<Ticket> };
  api: { response: unknown; detected: Detected; expect: Partial<Ticket> };
}

function expectTicket(actual: Partial<Ticket>, expected: Partial<Ticket>): void {
  expect(actual).toMatchObject(expected);
  const known: readonly string[] = TICKET_KEYS;
  expect(Object.keys(actual).filter((key) => !known.includes(key))).toEqual([]);
}

export function sourceContract(source: TicketSource, fx: SourceFixtures): void {
  describe(source.id, () => {
    it('has detect fixtures to check', () => {
      expect(fx.detect.length).toBeGreaterThan(0);
    });

    it('detects purely and deterministically', () => {
      for (const { url, instances = [], expect: expected } of fx.detect) {
        const [first, second] = withThrowingGlobals(PURITY_GLOBALS, () => [
          source.page.detect(url, instances),
          source.page.detect(url, instances),
        ]);
        expect(first, url).toEqual(expected);
        expect(second, url).toEqual(first);
      }
    });

    it('reads the page from the given document only', () => {
      const doc = new JSDOM(fx.page.html).window.document;
      const ticket = withThrowingGlobals(PURITY_GLOBALS, () => source.page.readPage(fx.page.detected, doc));
      expectTicket(ticket, fx.page.expect);
    });

    it('fetches through ctx.fetch only', async () => {
      const response = JSON.stringify(fx.api.response);
      const ticket = await withThrowingGlobals(PURITY_GLOBALS, () =>
        source.connector.fetchTicket(fx.api.detected, {
          fetch: async () => new Response(response, { headers: { 'content-type': 'application/json' } }),
          credential: async () => null,
        }),
      );
      expectTicket(ticket, fx.api.expect);
    });

    itIsRenderable(source);

    it('declares usable host rules', () => {
      for (const rule of source.hosts) {
        const literal = rule.replace('*.', '').replace(/\/\*$/, '/');
        expect(hostRuleMatches(rule, literal), rule).toBe(true);
      }
    });
  });
}
