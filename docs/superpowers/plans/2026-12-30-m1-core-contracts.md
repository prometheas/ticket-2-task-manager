# M1 Core Contracts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `packages/core`: the neutral domain model, the runtime-split source contract, the background-only sink contract, accounts with credential references, the template and defaults engine, the host protocol types, and a contract test kit that enforces all of it, with one ADR per decision.

**Architecture:** Plain TypeScript library with zero runtime dependencies. Providers implement `TicketSource` (a `page` half that is pure and DOM-only, a `connector` half that gets `fetch` and credentials) and `TaskSink` (background only, structured capabilities). The engine merges page and connector output by fidelity, renders templates, resolves defaults, and is the only path to `sink.send` via `deliver()`. A Vitest-based kit under `@t2tm/core/testing` runs the same assertions against every provider.

**Tech Stack:** TypeScript 5.7+ strict, pnpm 10.33.0 workspace, Vitest 5, jsdom 31 for page-half tests, nix dev shell.

**Spec:** `docs/superpowers/specs/2026-12-30-m1-core-contracts-design.md`

## Global Constraints

- Run every command inside the nix shell: `nix develop -c <cmd>` from the worktree root. Nothing is on the host PATH.
- Root `package.json` carries `"packageManager": "pnpm@10.33.0"`.
- `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `module: ESNext`, `moduleResolution: Bundler`, `target: ES2022`, `lib: ["ES2022", "DOM", "DOM.Iterable"]`, `noEmit`.
- `packages/core` has zero `dependencies`. `devDependencies` only: `typescript`, `vitest`, `jsdom`.
- Core never imports `webextension-polyfill`, `#imports`, or anything from `wxt`.
- All source files are ESM with explicit relative imports, no extension in the specifier (Bundler resolution, matches the spike).
- Dates are ISO strings: `dueDate` is `YYYY-MM-DD`, timestamps are full ISO 8601.
- Package ids: `@t2tm/core`, with subpath export `./testing`.
- Conventional commits, body, footer `Refs: #7`, and the `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>` trailer.
- Vitest files live in `packages/core/test/**/*.test.ts`; files that need a DOM start with `// @vitest-environment jsdom`.

## Review Focus

1. A template referencing a variable the ticket lacks (`{{sprint}}`) must render as empty, never the string `undefined`. Test added to Task 4.
2. A source whose `readPage` throws on an unexpected DOM must degrade to the `url` layer, not break the pill. Test added to Task 6.
3. `deliver()` when `sink.send` throws (network down, malformed URL) must return `{ kind: 'error', retryable: true }`, never reject. Test added to Task 8.
4. Tags that contain the sink's `single` separator (`"a, b"` into a `, `-joined field) must not split into extra tags downstream; the engine escapes nothing and must not try. Test in Task 8 pins that the join is literal.
5. Two accounts on the same host with the same identity external id must collapse to one key; two with different external ids must not. Test added to Task 2.

---

### Task 1: Workspace and package skeleton

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.npmrc`
- Create: `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/vitest.config.ts`
- Create: `packages/core/src/index.ts` (empty export), `packages/core/testing/index.ts` (empty export)
- Test: `packages/core/test/smoke.test.ts`

**Interfaces:**
- Produces: commands `pnpm test`, `pnpm typecheck` at the root; `@t2tm/core` and `@t2tm/core/testing` resolvable.

- [ ] **Step 1: Write root files.** Copy `tsconfig.base.json` and `.npmrc` verbatim from `spike/3-ux-prototype` (`git show spike/3-ux-prototype:tsconfig.base.json`). Root `package.json`: `"name": "ticket-2-task-manager"`, `"private": true`, `"type": "module"`, `"packageManager": "pnpm@10.33.0"`, scripts `"test": "pnpm -r test"`, `"typecheck": "pnpm -r typecheck"`. `pnpm-workspace.yaml`: `packages: ["packages/*", "apps/*"]`.

- [ ] **Step 2: Write `packages/core/package.json`.**
```json
{
  "name": "@t2tm/core", "version": "0.0.0", "private": true, "type": "module",
  "exports": { ".": "./src/index.ts", "./testing": "./testing/index.ts" },
  "scripts": { "test": "vitest run", "typecheck": "tsc -p tsconfig.json" },
  "devDependencies": { "typescript": "^5.7.0", "vitest": "^5.1.0", "jsdom": "^31.0.0" }
}
```
`tsconfig.json`: extends the base, `include: ["src", "testing", "test"]`. `vitest.config.ts`: `defineConfig({ test: { include: ['test/**/*.test.ts'], environment: 'node' } })`.

- [ ] **Step 3: Write the failing smoke test** `test/smoke.test.ts`: `test('core resolves', async () => { await expect(import('@t2tm/core')).resolves.toBeDefined(); })`.

- [ ] **Step 4: Install and run.** `nix develop -c pnpm install`, then `nix develop -c pnpm test`. Expected: 1 passed. `nix develop -c pnpm typecheck` passes with empty sources.

- [ ] **Step 5: Add `.direnv/`, `node_modules/`, `*.tsbuildinfo` to `.gitignore` if missing; commit.**
```bash
git add -A && git commit -m "chore: bootstrap the pnpm workspace and packages/core with Vitest"
```

### Task 2: Domain model

**Files:**
- Create: `packages/core/src/domain/identity.ts`, `ticket.ts`, `task.ts`, `account.ts`, `credentials.ts`
- Test: `packages/core/test/domain/account.test.ts`, `test/domain/credentials.test.ts`

**Interfaces:**
- Produces (exact names later tasks import):
  - `Identity { name: string; email?: string; avatarUrl?: string; externalId?: string }`
  - `PriorityLevel = 'low' | 'medium' | 'high'`; `Fidelity = 'url' | 'dom' | 'api'`
  - `Ticket { source; instance; key; title; url; status?; type?; priority?: { label: string; level?: PriorityLevel }; assignee?: Identity; reporter?: Identity; project?: { key: string; name: string }; labels: string[]; description?; dueDate?; fidelity: Fidelity; fetchedAt: string }`
  - `TaskDraft { title; note; url; dueDate?; tags: string[]; project?; flagged: boolean; priority?: PriorityLevel }`
  - `CredentialRef = string & { readonly __brand: 'CredentialRef' }`
  - `AccountDefaults { sinkAccountId?; templateId?; project?; tags?: string[] }`
  - `TrackerAccount { id; sourceId; instance; label; identity?; credentials: Record<string, CredentialRef>; settings: Record<string, string>; defaults: AccountDefaults; discoveredAt: string; lastSeenAt?: string }`
  - `SinkAccount { id; sinkId; label; credentials; settings; defaults: Omit<AccountDefaults, 'sinkAccountId'>; createdAt: string }`
  - `trackerAccountKey(a: Pick<TrackerAccount, 'sourceId' | 'instance' | 'identity'>): string` returning `` `${sourceId}|${instance}|${identity?.externalId ?? ''}` ``
  - `CredentialStore { get(ref: CredentialRef): Promise<string | null>; set(value: string): Promise<CredentialRef>; delete(ref: CredentialRef): Promise<void> }`
  - `class MemoryCredentialStore implements CredentialStore`

- [ ] **Step 1: Write failing tests.**
```ts
// account.test.ts
test('same host and external id collapse to one key', () => {
  expect(trackerAccountKey({ sourceId: 'jira', instance: 'a.atlassian.net', identity: { name: 'Y', externalId: 'u1' } }))
    .toBe(trackerAccountKey({ sourceId: 'jira', instance: 'a.atlassian.net', identity: { name: 'Other', externalId: 'u1' } }));
});
test('different external ids on one host are different keys', () => { /* u1 vs u2 → not equal */ });
test('missing identity keys as empty external id', () => { expect(key).toBe('jira|a.atlassian.net|'); });
// credentials.test.ts
test('set returns a ref that get resolves', async () => { const s = new MemoryCredentialStore(); const ref = await s.set('tok'); expect(await s.get(ref)).toBe('tok'); });
test('delete makes get return null', ...);
test('refs are not the secret', async () => { expect(ref).not.toContain('tok'); });
```
- [ ] **Step 2: Run** `nix develop -c pnpm --filter @t2tm/core test` → FAIL (modules missing).
- [ ] **Step 3: Implement the five domain files** with the types above. `MemoryCredentialStore` uses a `Map<string, string>` and `crypto.randomUUID()` for refs.
- [ ] **Step 4: Run tests** → PASS. `pnpm typecheck` clean.
- [ ] **Step 5: Commit** `feat(core): domain model, accounts and credential store`.

### Task 3: Contracts

**Files:**
- Create: `packages/core/src/contracts/fields.ts`, `capabilities.ts`, `results.ts`, `source.ts`, `sink.ts`, `hosts.ts`
- Test: `packages/core/test/contracts/hosts.test.ts`

**Interfaces:**
- Produces:
  - `FieldSpec { key; label; kind: 'text' | 'secret' | 'email' | 'select' | 'url'; placeholder?; help?; required?; options?: { value: string; label: string }[] }`
  - `SourceCapabilities { api: boolean; dom: boolean; identity: boolean; dueDate: boolean; priority: boolean; description: boolean }`
  - `Option { value: string; label: string }`
  - `SinkCapabilities` exactly as the spec's block; `options?(ctx: SinkContext): Promise<Option[]>`.
  - `Delivery = 'api' | 'url-scheme' | 'mail'`
  - `SendResult` and `VerifyResult { ok: boolean; message: string }` as the spec.
  - `HostRule = string` (a WebExtension match pattern such as `https://*.atlassian.net/*`); `hostRuleMatches(rule: HostRule, url: string): boolean` supporting `*` in the host's leftmost label and `*` as the whole path; `hostRuleForInstance(instance: string): HostRule` returning `` `https://${instance}/*` ``.
  - `Detected { instance: string; key: string; url: string }`
  - `SourcePage`, `SourceConnector`, `ConnectorContext`, `TicketSource` as the spec; `TicketSource.hosts: HostRule[]`.
  - `SinkContext { fetch: typeof fetch; credential(fieldKey: string): Promise<string | null> }`, `TaskSink` as the spec with `delivery(account: SinkAccount): Delivery`.

- [ ] **Step 1: Write failing tests** for `hostRuleMatches`: `https://*.atlassian.net/*` matches `https://acme.atlassian.net/browse/X-1` and not `https://atlassian.net.evil.com/`; `http://localhost:4173/*` matches with port; path wildcard only; `hostRuleForInstance('acme.atlassian.net')` equals `'https://acme.atlassian.net/*'`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the six files. Type-only files need no tests; `hosts.ts` parses the pattern with `new URL()` on a `*`-substituted host and compares scheme, host suffix and path prefix.
- [ ] **Step 4: Run tests, typecheck** → PASS.
- [ ] **Step 5: Commit** `feat(core): source and sink contracts with host rules`.

### Task 4: Template language

**Files:**
- Create: `packages/core/src/template/types.ts`, `parse.ts`, `render.ts`, `vars.ts`
- Test: `packages/core/test/template/render.test.ts`, `test/template/vars.test.ts`

**Interfaces:**
- Produces:
  - `TaskTemplate { id; name; title; note; tags: string[]; carryDueDate: boolean; carryPriority: boolean }`
  - `DEFAULT_TEMPLATE: TaskTemplate` with title `{{key}}: {{title}}`, note `{{url}}{{#status}}\n\nStatus: {{status}}{{/status}}{{#assignee}}\nAssignee: {{assignee}}{{/assignee}}{{#description}}\n\n{{description}}{{/description}}`, tags `['{{project}}']`, both carries `true`.
  - `type Node = { kind: 'text'; text: string } | { kind: 'var'; name: string } | { kind: 'section'; name: string; inverted: boolean; children: Node[] }`
  - `parse(src: string): Node[]` throwing `TemplateError` with `{ message, offset }` on an unclosed or mismatched section.
  - `render(src: string, vars: Record<string, string>): string` collapsing three or more newlines to two and trimming.
  - `ticketVars(t: Ticket, now?: Date): Record<string, string>` with keys `key title url status type priority priorityLevel assignee reporter project projectName labels instance source description dueDate today`.
  - `PLACEHOLDERS: { key: string; help: string }[]` listing the same keys.

- [ ] **Step 1: Write failing tests.**
```ts
test('substitutes variables', () => expect(render('{{key}}: {{title}}', { key: 'A-1', title: 'T' })).toBe('A-1: T'));
test('unknown variable renders empty, never "undefined"', () => expect(render('[{{sprint}}]', {})).toBe('[]'));
test('section renders when non-empty and is skipped when empty', ...);
test('inverted section renders only when empty', ...);
test('sections nest', () => expect(render('{{#a}}x{{#b}}y{{/b}}{{/a}}', { a: '1', b: '' })).toBe('x'));
test('unclosed section throws TemplateError with offset', ...);
test('collapses runs of blank lines and trims', ...);
test('ticketVars flattens identity names and project key/name', ...);
test('today is YYYY-MM-DD of the given clock', () => expect(ticketVars(t, new Date('2026-12-30T10:00:00Z')).today).toBe('2026-12-30'));
```
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** `parse` is a single pass with a regex `/\{\{\s*([#^/]?)\s*(\w+)\s*\}\}/g` and a stack of open sections. `render` walks nodes; a section is truthy when `vars[name]` is a non-empty string.
- [ ] **Step 4: Run tests** → PASS.
- [ ] **Step 5: Commit** `feat(core): template language with sections and ticket variables`.

### Task 5: Registry and detection

**Files:**
- Create: `packages/core/src/registry.ts`, `packages/core/src/engine/detect.ts`
- Test: `packages/core/test/registry.test.ts`

**Interfaces:**
- Consumes: `TicketSource`, `TaskSink`, `Detected`, `HostRule` (Task 3).
- Produces:
  - `class Registry { addSource(s): this; addSink(s): this; source(id): TicketSource; sink(id): TaskSink; sources(): readonly TicketSource[]; sinks(): readonly TaskSink[]; hostRules(): HostRule[] }`, throwing `DuplicateIdError` on a repeated id in either map.
  - `detect(sources: readonly TicketSource[], url: string, instancesBySource: Record<string, readonly string[]>): { source: TicketSource; detected: Detected } | null` in `engine/detect.ts`; `Registry.detect(url, instancesBySource)` delegates to it.

- [ ] **Step 1: Write failing tests** using two inline minimal sources whose `page.detect` matches different hosts: first registered wins on an ambiguous URL; unknown URL returns null; duplicate id throws `DuplicateIdError`; `hostRules()` is the de-duplicated union in registration order; instances for one source are not passed to another.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run tests** → PASS.
- [ ] **Step 5: Commit** `feat(core): registry with first-match detection`.

### Task 6: Fidelity merge

**Files:**
- Create: `packages/core/src/engine/merge.ts`
- Test: `packages/core/test/engine/merge.test.ts`

**Interfaces:**
- Produces:
  - `ticketFromDetected(sourceId: string, d: Detected, now: Date): Ticket` with `title = d.key`, `labels = []`, `fidelity = 'url'`.
  - `type Layers = { url: Ticket; dom?: Partial<Ticket>; api?: Partial<Ticket> }`
  - `mergeLayers(layers: Layers): Ticket`: field-wise, api over dom over url, a defined value (including empty string and empty array) wins; `fidelity` is the highest layer whose `title` is defined; `fetchedAt` from the url layer.
  - `safeReadPage(source: TicketSource, detected: Detected, doc: Document): Partial<Ticket>` returning `{}` when `readPage` throws.

- [ ] **Step 1: Write failing tests**: url only → fidelity url; url+dom with title → dom; url+dom+api with api title → api; api present without title keeps dom fidelity but takes api `status`; api `labels: []` beats dom labels; undefined api field lets dom value survive; `safeReadPage` returns `{}` when the source throws (file starts with `// @vitest-environment jsdom`, build the doc with `document.implementation.createHTMLDocument()`).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Merge iterates a fixed key list of `Ticket` (export `TICKET_KEYS` from `domain/ticket.ts` if not already there; add it in this task) so unknown provider fields never leak.
- [ ] **Step 4: Run tests** → PASS.
- [ ] **Step 5: Commit** `feat(core): fidelity merge of url, dom and api layers`.

### Task 7: Defaults and draft

**Files:**
- Create: `packages/core/src/engine/defaults.ts`, `packages/core/src/engine/draft.ts`
- Test: `packages/core/test/engine/draft.test.ts`

**Interfaces:**
- Consumes: `render`, `ticketVars`, `TaskTemplate`, `DEFAULT_TEMPLATE` (Task 4); accounts (Task 2).
- Produces:
  - `ResolvedDefaults { sinkAccountId?: string; templateId: string; project?: string; tags: string[] }`
  - `resolveDefaults(tracker: TrackerAccount | null, sink: SinkAccount | null, fallbackTemplateId = DEFAULT_TEMPLATE.id): ResolvedDefaults`: `sinkAccountId` from tracker only; `templateId` tracker → sink → fallback; `project` tracker → sink; `tags` is tracker tags then sink tags, de-duplicated, order kept.
  - `buildDraft(ticket: Ticket, tracker: TrackerAccount | null, sink: SinkAccount | null, template: TaskTemplate, now = new Date()): TaskDraft`: title and note rendered; `url = ticket.url`; `tags` = template tags rendered then defaults tags, whitespace runs replaced by `-`, empties dropped, de-duplicated; `project` from defaults; `dueDate` only when `carryDueDate`; `priority` = `ticket.priority?.level` only when `carryPriority`; `flagged = false`.

- [ ] **Step 1: Write failing tests**: chain order for templateId and project; tag concatenation and de-dup; draft title from DEFAULT_TEMPLATE equals `KEY: Title`; `{{project}}` tag of a ticket without project is dropped; `carryDueDate=false` yields no dueDate; `carryPriority` copies level and ignores label-only priority.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run tests** → PASS.
- [ ] **Step 5: Commit** `feat(core): defaults chain and draft builder`.

### Task 8: Capability shaping and deliver

**Files:**
- Create: `packages/core/src/engine/deliver.ts`
- Test: `packages/core/test/engine/deliver.test.ts`

**Interfaces:**
- Consumes: `TaskSink`, `SinkCapabilities`, `SendResult`, `Delivery` (Task 3); `TaskDraft` (Task 2).
- Produces:
  - `shapeDraft(draft: TaskDraft, caps: SinkCapabilities): TaskDraft` with rules: `note: false` → `note = ''`; `note.maxLength` → truncate to that length; `url: 'in-note'` → append `\n\n${url}` to note (after truncation is applied to the note alone) and set `url = ''`; `url: false` → `url = ''`; `dueDate: false` → delete; `tags: false` → `[]`; `tags.shape 'single'` → `[tags.join(separator ?? ', ')]` when non-empty; `project: false` → delete; `flag: false` → `flagged = false`; `priority: false` → delete. `url: 'field'` and `tags.shape 'list'` pass through.
  - `deliver(sink: TaskSink, draft: TaskDraft, account: SinkAccount, ctx: SinkContext): Promise<SendResult>`: shape, call `sink.send`, and return `{ kind: 'error', message, retryable: true }` if `send` rejects; return `{ kind: 'error', message: 'contract violation: …', retryable: false }` if the result kind disagrees with `sink.delivery(account)` (`created` requires `api`; `open-url` requires `url-scheme` or `mail`).

- [ ] **Step 1: Write failing tests**: each shaping rule above as its own `test`; `'single'` join is literal (`['a, b', 'c']` → `['a, b, c']`); `deliver` passes the shaped draft to a spy `send`; rejecting `send` → error retryable true; `created` from a `url-scheme` sink → error retryable false; valid results pass through unchanged.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run tests** → PASS.
- [ ] **Step 5: Commit** `feat(core): capability shaping and the deliver entry point`.

### Task 9: Host protocol types

**Files:**
- Create: `packages/core/src/engine/protocol.ts`
- Test: `packages/core/test/engine/protocol.test.ts`

**Interfaces:**
- Produces:
  - `PageState { detected: Detected | null; ticket: Ticket | null; trackerAccountId: string | null; sourceId: string | null }`
  - `type Msg = | { type: 'page:state' } | { type: 'page:detected'; detected: Detected; sourceId: string; page: Partial<Ticket> } | { type: 'ticket:resolve'; sourceId: string; detected: Detected; page: Partial<Ticket> } | { type: 'task:send'; ticket: Ticket; draft: TaskDraft; sinkAccountId: string } | { type: 'settings:open' } | { type: 'account:ensure'; sourceId: string; instance: string } | { type: 'sink:verify'; sinkAccountId: string }`
  - `type Reply<M extends Msg>` mapping: `page:state` → `PageState`; `ticket:resolve` → `Ticket`; `task:send` → `SendResult`; `account:ensure` → `{ account: TrackerAccount; discovered: boolean }`; `sink:verify` → `VerifyResult`; others → `{ ok: true }`.
  - `type Handlers = { [T in Msg['type']]?: (msg: Extract<Msg, { type: T }>) => Promise<Reply<Extract<Msg, { type: T }>>> }`
  - `defineHandler(handlers: Handlers): (msg: Msg) => Promise<unknown>` dispatching by `type` and throwing `UnhandledMessageError` for a missing handler.

- [ ] **Step 1: Write failing tests**: dispatch calls the right handler with the message; missing handler throws `UnhandledMessageError` naming the type; a compile-time assertion that `Reply<{ type: 'task:send' }>` is `SendResult` using `expectTypeOf`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run tests** → PASS.
- [ ] **Step 5: Commit** `feat(core): typed host protocol and handler helper`.

### Task 10: Contract test kit and fakes

**Files:**
- Create: `packages/core/testing/purity.ts`, `fakes.ts`, `source-contract.ts`, `sink-contract.ts`, `index.ts` (replace the empty one)
- Test: `packages/core/test/testing/fakes.contract.test.ts`, `test/testing/kit-rejects.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces:
  - `withThrowingGlobals<T>(names: readonly string[], fn: () => T): T` in `purity.ts`: temporarily replaces each named global (`fetch`, `chrome`, `browser`, `document`, `window`, `localStorage`, `XMLHttpRequest`) with a `Proxy` whose every trap throws `PurityViolation(name)`, restores on exit, works for sync and async `fn`.
  - `SourceFixtures { detect: { url: string; instances?: string[]; expect: Detected | null }[]; page: { html: string; detected: Detected; expect: Partial<Ticket> }; api: { response: unknown; detected: Detected; expect: Partial<Ticket> } }`
  - `sourceContract(source: TicketSource, fx: SourceFixtures): void` registering a `describe(source.id)` with the spec's assertions: detect purity and determinism (called twice, deep-equal), each detect fixture, `readPage` under throwing globals against a jsdom document built from `fx.page.html` and result keys ⊆ `TICKET_KEYS`, `fetchTicket` with a stub `ctx.fetch` returning `fx.api.response` under throwing globals, `settings` keys unique, `secret` fields have no placeholder longer than 0 that matches `/^[A-Za-z0-9_-]{16,}$/`, `JSON.stringify` of the source with functions stripped does not throw, every `hosts` entry parses via `hostRuleMatches`.
  - `SinkFixtures { accounts: SinkAccount[]; drafts?: TaskDraft[]; fetch?: typeof fetch }`
  - `sinkContract(sink: TaskSink, fx: SinkFixtures): void`: for each account, `deliver` with a maximal draft hands `send` only capability-allowed fields (spy wraps `send`), result kind agrees with `delivery(account)`, `verify` if present returns a `VerifyResult`, settings assertions as above, serialisable.
  - `fakeSource: TicketSource` (`id: 'fake'`, hosts `['https://fake.test/*']`, detect `/^https:\/\/fake\.test\/t\/([A-Z]+-\d+)/`, readPage reads `h1`, fetchTicket parses `{ title, status }` JSON) and `fakeSink: TaskSink` (`id: 'fake-sink'`, delivery from `settings.channel` `'api' | 'url'`, capabilities with `url: 'in-note'`, `tags: { shape: 'single' }`).
  - `fakeSourceFixtures`, `fakeSinkFixtures`.

- [ ] **Step 1: Write the failing tests.** `fakes.contract.test.ts` (jsdom) calls `sourceContract(fakeSource, fakeSourceFixtures)` and `sinkContract(fakeSink, fakeSinkFixtures)`. `kit-rejects.test.ts` defines `impureSource` whose `page.detect` calls `fetch` and asserts `withThrowingGlobals(['fetch'], () => impureSource.page.detect(url, []))` throws `PurityViolation`, and defines a sink returning `created` from a `url` channel and asserts `deliver` yields `retryable: false` error.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the kit. jsdom document for `readPage`: `new (await import('jsdom')).JSDOM(html).window.document`, created before entering the throwing-globals scope and passed in explicitly.
- [ ] **Step 4: Run tests** → PASS, including the fake suites.
- [ ] **Step 5: Commit** `feat(core): contract test kit with purity checks and fakes`.

### Task 11: Public surface, ADRs and docs

**Files:**
- Modify: `packages/core/src/index.ts`
- Create: `docs/adr/0001-runtime-split.md`, `0002-fidelity-merge.md`, `0003-structured-capabilities.md`, `0004-template-language.md`, `0005-account-identity-and-credential-refs.md`, `0006-host-executed-delivery.md`, `docs/adr/README.md`
- Modify: `AGENTS.md` (commands and layout), `README.md` (status line)
- Test: `packages/core/test/exports.test.ts`

**Interfaces:**
- Produces: `index.ts` re-exports every type from `domain/*`, `contracts/*`, `template/*`, `engine/*`, `registry`, plus values `DEFAULT_TEMPLATE`, `PLACEHOLDERS`, `TICKET_KEYS`, `render`, `parse`, `ticketVars`, `trackerAccountKey`, `MemoryCredentialStore`, `Registry`, `detect`, `ticketFromDetected`, `mergeLayers`, `safeReadPage`, `resolveDefaults`, `buildDraft`, `shapeDraft`, `deliver`, `defineHandler`, `hostRuleMatches`, `hostRuleForInstance`. Nothing from `testing/`.

- [ ] **Step 1: Write failing test** `exports.test.ts`: imports `@t2tm/core` and asserts each value above is defined and `typeof deliver === 'function'`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Write `index.ts`; run tests and typecheck** → PASS.
- [ ] **Step 4: Write the six ADRs** in MADR-lite (Status, Context, Decision, Consequences), each under 40 lines, context and decision taken from the spec's matching section; `docs/adr/README.md` lists them. Update `AGENTS.md`: add `pnpm test` to commands, `packages/core` and `docs/adr` to layout, and a line "Providers must pass `sourceContract`/`sinkContract` from `@t2tm/core/testing`". Update `README.md` status to say M1 core exists and the spike is on its branch.
- [ ] **Step 5: Full run** `nix develop -c sh -c 'pnpm typecheck && pnpm test'` → all green.
- [ ] **Step 6: Commit** `docs: ADRs for the M1 contracts and core exports`.

### Task 12: Pull request

- [ ] **Step 1:** Rebase on `origin/main` (PR 6 may have merged the docs; resolve by taking main's versions).
- [ ] **Step 2:** Push `feat/7-core-contracts` and open a PR titled `feat(core): M1 domain model and provider contracts`, body with summary, link to spec and plan, test plan (`pnpm typecheck`, `pnpm test`), `Closes #7`, and the generated-with footer. Link it in T3.
