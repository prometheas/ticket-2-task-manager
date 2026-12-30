# M2 Walking Skeleton Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Chrome build on `@t2tm/core` that sends a Jira Cloud ticket to OmniFocus from a pill on the ticket page, with one OmniFocus account configured on a minimal options page.

**Architecture:** `packages/providers` holds the Jira Cloud source and OmniFocus sink, each passing the core contract kit. `apps/extension` (WXT + React) splits by runtime as ADR 0001 decided: the content script runs only the page half and talks to the background through core's `Msg` union; the background owns the registry, storage, connectors and `deliver()`. A demo Jira server and one Playwright smoke test exercise the whole path without a tenant.

**Tech Stack:** TypeScript 5.9 (range `^5.7.0`), pnpm workspace, WXT `^0.20.27` with `@wxt-dev/module-react ^1.1.0`, React 19, Vitest `^5.1.0` + jsdom `^31.0.0` (same ranges as `packages/core`), `@playwright/test` pinned to `1.65.2` (the flake's `playwright-driver` version), Node 22 via `nix develop`.

**Spec:** `docs/superpowers/specs/2026-12-30-m2-walking-skeleton-design.md` (M2), on top of `docs/superpowers/specs/2026-12-30-m1-core-contracts-design.md` (binding for core).

## Global Constraints

- Run every command through `nix develop -c <cmd>` from the worktree root `/Users/yanni/Git-Repositories/public/ticket-2-task-manager/9-walking-skeleton`; `node`, `pnpm` and `gh` are not on the host PATH. Never suggest Homebrew or `npx`.
- `packages/core` is M1's deliverable and is not modified by this plan. If a task cannot proceed without a core change, stop and report `NEEDS_CONTEXT`.
- Provider-neutral extension: nothing under `apps/extension` names Jira, Atlassian or OmniFocus in code or UI strings; names come from `registry.source(id).name` / `registry.sink(id).name`. `scripts/demo-server.mjs`, `demo/`, `apps/extension/e2e/` and docs are fixtures and may name them.
- Content scripts use only `browser.runtime.sendMessage`, `browser.runtime.getURL`, `browser.runtime.id`, `storage` (via `wxt/utils/storage`) and `i18n`. Everything else happens in the background. Use `browser` from `#imports`, never `chrome.*`.
- Hosts call `deliver()` from core, never `sink.send`. Only the content script executes `open-url`, with `location.assign(url)`.
- Every source and sink registered passes `sourceContract` / `sinkContract` from `@t2tm/core/testing`.
- Manifest `host_permissions` and content-script `matches` are derived from `registry.hostRules()` through `manifestMatches`; no hand-written host list.
- Files under `apps/extension/.output` and `.wxt` are never committed.
- TypeScript: every package extends `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, `noEmit`). Tests live in `<package>/test/**/*.test.ts` (or `.tsx`), run by Vitest; `pnpm typecheck` and `pnpm test` at the root must pass before every commit.
- Commits: conventional, subject under 72 chars, a body with the key details, footer `Refs: #9`, and the trailer `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`.
- Do not push and do not open a PR; the controller does that.

## Review Focus

1. **Jira API refused** (401, strict CSP, SSO redirect): the pill must still appear with the DOM title and a "from page" badge, never a blank page or a thrown error. Test in Task 5 (`ticket:resolve` with a rejecting fetch).
2. **No task app configured yet**: clicking the pill opens the panel with "Connect a task app first" and a working Settings button (the spike's silent "Add one" bug). Test in Task 5 (`settings:open` calls `openOptionsPage`) and Task 6 (`pickDefaultSink([])` is null).
3. **Mail Drop account without an address**: `send` returns a non-retryable error naming the account, never a `mailto:` to nobody. Test in Task 3.
4. **Board navigation without a page load** (`?selectedIssue=` changes in the SPA): detection re-runs on `wxt:locationchange` and the panel follows. Test in Task 2 (`detect` on `selectedIssue` URLs) and Task 6 (the `shouldRefresh` helper).
5. **ADF descriptions with lists, mentions and inline cards** flatten to readable text, never `[object Object]` or `undefined`. Test in Task 2 (`adf.test.ts`).

---

### Task 1: Workspace scaffold for providers and extension

**Files:**
- Create: `packages/providers/package.json`, `packages/providers/tsconfig.json`, `packages/providers/vitest.config.ts`, `packages/providers/src/index.ts`, `packages/providers/test/smoke.test.ts`
- Create: `apps/extension/package.json`, `apps/extension/tsconfig.json`, `apps/extension/wxt.config.ts`, `apps/extension/vitest.config.ts`, `apps/extension/entrypoints/background.ts`, `apps/extension/test/smoke.test.ts`
- Copy from the spike worktree `/Users/yanni/Git-Repositories/public/ticket-2-task-manager/3-ux-prototype/apps/extension/`: `public/icon/{16,32,48,96,128}.png` → `apps/extension/public/icon/`, `assets/ui.css` → `apps/extension/assets/ui.css`
- Modify: root `package.json` (scripts)

**Interfaces:**
- Produces: `@t2tm/providers` exporting `createRegistry(): Registry` (empty registry for now); `@t2tm/extension` building to `apps/extension/.output/chrome-mv3/`.

- [ ] **Step 1: providers package**

`packages/providers/package.json`: name `@t2tm/providers`, `"type": "module"`, `"exports": { ".": "./src/index.ts" }`, scripts `test: vitest run`, `typecheck: tsc -p tsconfig.json`, `dependencies: { "@t2tm/core": "workspace:*" }`, devDependencies `typescript ^5.7.0`, `vitest ^5.1.0`, `jsdom ^31.0.0`. `tsconfig.json` extends `../../tsconfig.base.json`, `include: ["src", "test"]`. `vitest.config.ts` mirrors core's (`include: ['test/**/*.test.ts']`, `environment: 'node'`). `src/index.ts`:

```ts
import { Registry } from '@t2tm/core';
export function createRegistry(): Registry { return new Registry(); }
```

`test/smoke.test.ts` asserts `createRegistry().sources()` has length 0.

- [ ] **Step 2: extension package**

`apps/extension/package.json` as in the spike (name `@t2tm/extension`, scripts `dev: wxt`, `build: wxt build`, `zip: wxt zip`, `typecheck: wxt prepare && tsc --noEmit`, `test: vitest run`, `postinstall: wxt prepare`), dependencies `@t2tm/core`, `@t2tm/providers` (`workspace:*`), `react ^19.0.0`, `react-dom ^19.0.0`; devDependencies `@types/react ^19.0.0`, `@types/react-dom ^19.0.0`, `@wxt-dev/module-react ^1.1.0`, `typescript ^5.7.0`, `vitest ^5.1.0`, `jsdom ^31.0.0`, `wxt ^0.20.27`. `tsconfig.json` extends `./.wxt/tsconfig.json` with `strict`, `noUncheckedIndexedAccess`, `jsx: react-jsx`. `wxt.config.ts`: `modules: ['@wxt-dev/module-react']`, manifest `name: 'Ticket → Task'`, `short_name: 'Ticket2Task'`, `description: 'Send the ticket on this page to your task app.'`, `permissions: ['storage']`. `vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';
export default defineConfig({ plugins: [WxtVitest()], test: { include: ['test/**/*.test.{ts,tsx}'] } });
```

`entrypoints/background.ts`: `export default defineBackground(() => {});` (imported from `#imports`). `test/smoke.test.ts` defines `storage.defineItem<number>('local:n', { fallback: 1 })`, calls `fakeBrowser.reset()` in `beforeEach`, asserts `getValue()` is `1` then `2` after `setValue(2)`.

- [ ] **Step 3: root scripts and install**

Root `package.json` scripts: keep `test`, `typecheck`; add `dev: pnpm --filter @t2tm/extension dev`, `build: pnpm --filter @t2tm/extension build`, `zip: pnpm --filter @t2tm/extension zip`. Run `nix develop -c pnpm install` (lockfile updates are expected and committed).

- [ ] **Step 4: Verify**

Run: `nix develop -c sh -c 'pnpm typecheck && pnpm test && pnpm build'`
Expected: typecheck clean, 3 test files pass (core 15 + the two smokes), `apps/extension/.output/chrome-mv3/manifest.json` exists and contains `"storage"`.

- [ ] **Step 5: Commit**

`chore(workspace): scaffold providers and extension packages`

---

### Task 2: Jira Cloud source

**Files:**
- Create: `packages/providers/src/sources/jira-cloud.ts`, `packages/providers/src/sources/adf.ts`
- Test: `packages/providers/test/jira-cloud.contract.test.ts`, `packages/providers/test/jira-cloud.test.ts`, `packages/providers/test/adf.test.ts`

**Interfaces:**
- Consumes: `TicketSource`, `Detected`, `Ticket`, `Identity`, `ConnectorContext` from `@t2tm/core`; `sourceContract`, `SourceFixtures` from `@t2tm/core/testing`.
- Produces: `export const jiraCloud: TicketSource` (id `'jira'`, name `'Jira'`); `export function adfToText(node: unknown): string`; `export class JiraApiError extends Error { readonly status: number }`.

- [ ] **Step 1: Failing tests**

`adf.test.ts`: `adfToText` of a doc with a paragraph, a bulletList of two items, a mention `{ attrs: { text: '@Jane' } }`, an inlineCard `{ attrs: { url: 'https://x.test' } }` and a hardBreak returns `'Intro\n• one\n• two\n@Jane https://x.test\nline'` after trimming; `adfToText(null)` and `adfToText('plain')` return `''`; no output contains `'[object Object]'` or `'undefined'`.

`jira-cloud.test.ts`:
- `detect('https://acme.atlassian.net/browse/ACME-12', [])` → `{ instance: 'acme.atlassian.net', key: 'ACME-12', url: 'https://acme.atlassian.net/browse/ACME-12' }`
- `detect('https://acme.atlassian.net/jira/software/projects/ACME/boards/1?selectedIssue=ACME-7', [])` → key `ACME-7`, url `https://acme.atlassian.net/browse/ACME-7`
- `detect('https://jira.corp.example/browse/OPS-1', ['jira.corp.example'])` → instance `jira.corp.example`; same URL with `[]` → `null`
- `detect('http://localhost:4173/browse/DEMO-42', [])` → instance `localhost:4173`, url `http://localhost:4173/browse/DEMO-42`
- `detect('https://acme.atlassian.net/jira/dashboards', [])` → `null`
- `fetchTicket` with a stub `ctx.fetch` returning the demo JSON shape maps `priority: { name: 'High' }` → `{ label: 'High', level: 'high' }`, `'Medium'` → `medium`, `'Lowest'` → `low`, `'Blocker'` → `{ label: 'Blocker' }` with no `level`; `assignee` → `{ name, email, avatarUrl }`; `description` ADF → text; `duedate: null` → no `dueDate` key.
- `fetchTicket` with a 401 response rejects with `JiraApiError` whose `status` is `401`.
- `identify` with `/rest/api/3/myself` returning `{ accountId: 'abc', displayName: 'Demo User', emailAddress: 'demo@example.com' }` → `{ name: 'Demo User', email: 'demo@example.com', externalId: 'abc' }`; a 403 → `null`.

`jira-cloud.contract.test.ts` (`// @vitest-environment jsdom`): `sourceContract(jiraCloud, fixtures)` with detect fixtures (two positive, two negative), `page: { html: '<h1 data-testid="issue.views.issue-base.foundation.summary.heading"> Fix login </h1><span data-testid="issue.views.issue-base.foundation.status.status-field-wrapper">In Progress</span>', detected, expect: { title: 'Fix login', status: 'In Progress' } }`, `api: { response: <demo JSON>, detected, expect: { title, status: 'In Progress', labels: ['frontend','safari'] } }`.

- [ ] **Step 2: Run, expect failure** (`nix develop -c pnpm --filter @t2tm/providers test`)

- [ ] **Step 3: Implement**

`jira-cloud.ts`: `hosts: ['https://*.atlassian.net/*', 'http://localhost/*', 'http://127.0.0.1/*']`, `settings: []`, `capabilities: { api: true, dom: true, identity: true, dueDate: true, priority: true, description: true }`. `page.detect` is pure (URL parsing only; host accepted when it ends with `.atlassian.net`, is in `instances`, or matches `/^(localhost|127\.0\.0\.1)(:\d+)?$/`). `page.readPage` reads title from `[data-testid="issue.views.issue-base.foundation.summary.heading"], #summary-val` and status from `[data-testid="issue.views.issue-base.foundation.status.status-field-wrapper"], #status-val`, returning only defined keys. `connector.fetchTicket` GETs `${origin}/rest/api/3/issue/${key}?fields=summary,status,assignee,reporter,priority,labels,duedate,issuetype,project,description` with `credentials: 'include'` and `Accept: application/json`; throws `JiraApiError` when `!res.ok`. `connector.identify` GETs `/rest/api/3/myself`, returns `null` on any failure. Origin is `http://` for localhost hosts, `https://` otherwise. Priority levels: `Highest`/`High` → `high`, `Medium` → `medium`, `Low`/`Lowest` → `low`.

- [ ] **Step 4: Run, expect pass**. Then register in `src/index.ts`: `createRegistry()` adds `jiraCloud`; export `jiraCloud`, `adfToText`, `JiraApiError`.

- [ ] **Step 5: Commit** `feat(providers): Jira Cloud source on the M1 contract`

---

### Task 3: OmniFocus sink

**Files:**
- Create: `packages/providers/src/sinks/omnifocus.ts`, `packages/providers/src/sinks/url-scheme.ts`
- Test: `packages/providers/test/omnifocus.contract.test.ts`, `packages/providers/test/omnifocus.test.ts`

**Interfaces:**
- Produces: `export const omnifocus: TaskSink` (id `'omnifocus'`, name `'OmniFocus'`); `export function qs(params: Record<string, string | boolean | undefined>): string`.

- [ ] **Step 1: Failing tests**

`omnifocus.test.ts`:
- `delivery({ settings: { channel: 'url' } })` → `'url-scheme'`; `{ channel: 'maildrop' }` → `'mail'`; missing channel → `'url-scheme'`.
- `send(draft, urlAccount, ctx)` → `{ kind: 'open-url', url }` where `url` starts with `omnifocus:///add?` and decodes to `name=<title>`, `note=<note>`, `project=<project>`, `context=<tags[0]>`, `due=<dueDate>`, `flag=true` when flagged, `autosave=true`; no `flag` param when not flagged; no `project` param when undefined.
- `send(draft, maildropAccount)` with `maildrop: 'me.abc@sync.omnigroup.com'` → `open-url` with `mailto:me.abc%40sync.omnigroup.com?subject=<title>&body=<note>`; when tags present the body ends with `\n\nTags: a, b`.
- `send(draft, maildropAccount)` with empty `maildrop` → `{ kind: 'error', retryable: false, message }` with `message` containing the account label.
- `qs({ a: 'x y', b: undefined, c: '', d: true, e: false })` → `'a=x%20y&d=true'`.

`omnifocus.contract.test.ts`: `sinkContract(omnifocus, { accounts: [urlAccount, maildropAccount] })`.

- [ ] **Step 2: Run, expect failure**

- [ ] **Step 3: Implement**

`settings`: `{ key: 'channel', label: 'Delivery', kind: 'select', required: true, options: [{ value: 'url', label: 'URL scheme (OmniFocus on this Mac)' }, { value: 'maildrop', label: 'Mail Drop (opens your mail app)' }] }`, `{ key: 'maildrop', label: 'Mail Drop address', kind: 'email', placeholder: 'you.abc123@sync.omnigroup.com', help: 'Only for Mail Drop delivery.' }`. `capabilities: { note: {}, url: 'in-note', dueDate: { time: false }, tags: { shape: 'single', separator: ',' }, project: { shape: 'free-text' }, flag: true, priority: false }`. `delivery` per channel. `send` never touches `ctx.fetch`.

- [ ] **Step 4: Run, expect pass**. Register in `createRegistry()` (`addSink(omnifocus)`); export `omnifocus`.

- [ ] **Step 5: Commit** `feat(providers): OmniFocus sink with URL scheme and Mail Drop channels`

---

### Task 4: Extension utilities: registry, manifest matches, storage, ids, messaging

**Files:**
- Create: `apps/extension/utils/registry.ts`, `apps/extension/utils/manifest.ts`, `apps/extension/utils/storage.ts`, `apps/extension/utils/ids.ts`, `apps/extension/utils/messaging.ts`
- Modify: `apps/extension/wxt.config.ts` (host permissions from `manifestMatches`)
- Test: `apps/extension/test/manifest.test.ts`, `apps/extension/test/storage.test.ts`, `apps/extension/test/messaging.test.ts`

**Interfaces:**
- Produces: `export const registry: Registry` (from `createRegistry()`); `export function manifestMatches(rules: readonly HostRule[]): string[]` (de-duplicated, ports stripped from the host part, order kept); `export const MATCHES: string[]` = `manifestMatches(registry.hostRules())`; storage items `trackerAccounts: WxtStorageItem<TrackerAccount[]>` (`local:trackerAccounts`, fallback `[]`), `sinkAccounts` (`local:sinkAccounts`, `[]`), `templates` (`local:templates`, `[DEFAULT_TEMPLATE]`), `prefs: WxtStorageItem<Prefs>` with `interface Prefs { lastSinkAccountId?: string }` (`local:prefs`, `{}`); `export function newId(prefix: string): string` (`${prefix}_${crypto.randomUUID()}`); `export function sendToBackground<M extends Msg>(msg: M): Promise<Reply<M>>`; `export function onMessage(handler: (msg: Msg, sender: Browser.runtime.MessageSender) => Promise<unknown>): void` which replies `{ kind: 'error', message, retryable: false }` when the handler rejects and always returns `true` from the listener.

- [ ] **Step 1: Failing tests**

`manifest.test.ts`: `manifestMatches(['https://*.atlassian.net/*', 'http://localhost:4173/*', 'http://localhost/*', 'https://*.atlassian.net/*'])` → `['https://*.atlassian.net/*', 'http://localhost/*']`; `MATCHES` contains `'https://*.atlassian.net/*'`.
`storage.test.ts` (with `fakeBrowser.reset()`): `templates.getValue()` → `[DEFAULT_TEMPLATE]`; `prefs.getValue()` → `{}`; `newId('snk')` matches `/^snk_[0-9a-f-]{36}$/`.
`messaging.test.ts`: register `onMessage(async () => { throw new Error('boom'); })`, then `fakeBrowser.runtime.sendMessage({ type: 'settings:open' })` resolves to `{ kind: 'error', message: 'boom', retryable: false }`; with a handler returning `{ ok: true }`, `sendToBackground({ type: 'settings:open' })` resolves to `{ ok: true }`.

- [ ] **Step 2: Run, expect failure**

- [ ] **Step 3: Implement**; in `wxt.config.ts` import `MATCHES` from `./utils/manifest` and set `host_permissions: MATCHES`.

- [ ] **Step 4: Run tests, then `pnpm build`; expect the built manifest's `host_permissions` to equal `MATCHES`.**

- [ ] **Step 5: Commit** `feat(extension): registry, manifest matches, storage items and messaging`

---

### Task 5: Background handlers

**Files:**
- Create: `apps/extension/utils/handlers.ts`
- Modify: `apps/extension/entrypoints/background.ts`
- Test: `apps/extension/test/handlers.test.ts`

**Interfaces:**
- Consumes: core `defineHandler`, `Handlers`, `mergeLayers`, `ticketFromDetected`, `deliver`, `trackerAccountKey`; Task 4 storage items and `registry`.
- Produces: `export interface HandlerDeps { registry: Registry; fetch: typeof fetch; openOptionsPage(): Promise<void>; now(): Date }`; `export function createHandlers(deps: HandlerDeps): Handlers`; `background.ts` wires `onMessage(defineHandler(createHandlers({ registry, fetch: globalThis.fetch.bind(globalThis), openOptionsPage: () => browser.runtime.openOptionsPage(), now: () => new Date() })))`.

Handler behaviour:
- `ticket:resolve { sourceId, detected, page }`: `url = ticketFromDetected(sourceId, detected, now())`; `api = await source.connector.fetchTicket(detected, ctx)` inside try/catch → `undefined` on throw; return `mergeLayers({ url, dom: page, api })`. `ctx.account` is the tracker account for `(sourceId, detected.instance)` if one exists; `ctx.credential` resolves `null` in M2.
- `account:ensure { sourceId, instance }`: look up by `(sourceId, instance)`; if found, set `lastSeenAt`, fill `identity` via `connector.identify` when missing, save, return `{ account, discovered: false }`; else identify, create `{ id: newId('trk'), sourceId, instance, label: `${source.name} · ${instance}`, identity, credentials: {}, settings: {}, defaults: {}, discoveredAt, lastSeenAt }`, save, return `discovered: true`. If identity is known and another account has the same `trackerAccountKey`, return that one.
- `task:send { ticket, draft, sinkAccountId }`: find the sink account or return `{ kind: 'error', message: 'That task app account no longer exists.', retryable: false }`; `result = await deliver(sink, draft, account, { fetch, credential })`; on non-error set `prefs.lastSinkAccountId`; return result.
- `sink:verify`: `sink.verify?.(account, ctx) ?? { ok: true, message: 'Nothing to verify for this app.' }`; missing account → `{ ok: false, message: 'Account not found.' }`.
- `settings:open`: `await deps.openOptionsPage(); return { ok: true }`.
- `page:state` and `page:detected` are not handled here (page-side messages).

- [ ] **Step 1: Failing tests** (`fakeBrowser.reset()` before each; use `jiraCloud`/`omnifocus` through `registry`, with `deps.fetch` stubbed per test)

- `ticket:resolve` with fetch returning demo JSON → `fidelity: 'api'`, title from API.
- `ticket:resolve` with fetch rejecting → `fidelity: 'dom'` when `page.title` is set, `'url'` when `page` is `{}`; never rejects.
- `account:ensure` twice for the same `(sourceId, instance)` → second call `discovered: false`, one stored account; identity filled from `/myself` stub with `externalId`.
- `task:send` with a stored URL-scheme account → `open-url` whose url starts with `omnifocus:///add?`; `prefs.lastSinkAccountId` equals the account id afterwards.
- `task:send` with an unknown account id → `error`, `retryable: false`.
- `settings:open` → `openOptionsPage` spy called once.
- `defineHandler(createHandlers(deps))({ type: 'page:state' })` rejects with `UnhandledMessageError`.

- [ ] **Step 2: Run, expect failure** — **Step 3: Implement** — **Step 4: Run, expect pass; `pnpm build` passes**

- [ ] **Step 5: Commit** `feat(extension): background handlers over the core protocol`

---

### Task 6: Content script, pill and review panel

**Files:**
- Create: `apps/extension/utils/page-flow.ts`, `apps/extension/entrypoints/ticket.content/index.tsx`, `apps/extension/entrypoints/ticket.content/Panel.tsx`, `apps/extension/entrypoints/ticket.content/panel.css`, `apps/extension/components/TicketCard.tsx`, `apps/extension/components/DraftEditor.tsx`, `apps/extension/components/SinkPicker.tsx`, `apps/extension/hooks/useStorage.ts`
- Test: `apps/extension/test/page-flow.test.ts`

**Interfaces:**
- Produces in `page-flow.ts` (pure, no browser globals): `export function pickDefaultSink(sinks: readonly SinkAccount[], tracker: TrackerAccount | null, prefs: Prefs): SinkAccount | null` (tracker default → last used → first → null); `export function templateFor(templates: readonly TaskTemplate[], tracker: TrackerAccount | null, sink: SinkAccount | null): TaskTemplate` (`resolveDefaults(...).templateId`, falling back to the template with id `'default'`, then `templates[0]`, then `DEFAULT_TEMPLATE`); `export function shouldRefresh(prev: Detected | null, next: Detected | null): boolean` (true when `next` is non-null and `prev?.url !== next.url`); `export function deliveryNotice(delivery: Delivery, sinkName: string): string` (`'api'` → `Created in ${sinkName}.`; `'url-scheme'` → `Handed to ${sinkName}. Delivery cannot be confirmed from here.`; `'mail'` → `Opened your mail app for ${sinkName}. Send the message to finish.`).
- Content script flow (`index.tsx`): `defineContentScript({ matches: MATCHES, cssInjectionMode: 'ui', runAt: 'document_idle' })`. `refresh()`: `hit = registry.detect(location.href, {})`; none → clear state and unmount; else `page = safeReadPage(hit.source, hit.detected, document)`; set state detected; mount the shadow-root panel once (`createShadowRootUi`, name `t2t-panel`, anchor `body`); `ticket = await sendToBackground({ type: 'ticket:resolve', sourceId, detected, page })`; `{ account, discovered } = await sendToBackground({ type: 'account:ensure', sourceId, instance })`; publish `{ detected, ticket, trackerAccount: account, sourceId, discovered }` to subscribers. Re-run on `wxt:locationchange` when `shouldRefresh`. If `ticket.fidelity === 'url'`, re-run once after 2500 ms (Jira renders late). Answer `page:state` with `{ detected, ticket, trackerAccountId, sourceId }`; any other message → `{ ok: true }`.
- Panel: pill with `Send to ${sinkName}` (one click sends with defaults when a sink account exists; otherwise opens the panel) and a `▾` button that opens the review panel: `TicketCard` (key, status, type, fidelity badge `full details` / `from page` / `URL only`, title, "via <account label> as <identity>"), `SinkPicker` (select over sink accounts, `⚙︎` → `settings:open`; empty state "No task app connected yet." + "Add one" button → `settings:open`), `DraftEditor` shaped by `SinkCapabilities` (title always; note when `caps.note`; tags when `caps.tags`; project when `caps.project`; due date when `caps.dueDate`; flag when `caps.flag`), Cancel / Send. Draft comes from `buildDraft(ticket, tracker, sink, templateFor(...))`. On Send: `result = await sendToBackground({ type: 'task:send', ticket, draft, sinkAccountId })`; `open-url` → `location.assign(result.url)` then show `deliveryNotice(registry.sink(sink.sinkId).delivery(sink), sinkName)`; `created` → notice with Open link when `url`; `error` → red notice with the message. A notice "New tracker account: <label>" with a Settings button appears when `discovered`. Styles: copy `panel.css` from the spike; `ui.css` is already in `assets/`.
- `useStorage(item)` as in the spike (`getValue` then `watch`).

- [ ] **Step 1: Failing tests** for the four `page-flow.ts` functions: tracker default wins over last used; last used wins over first; empty → null; `templateFor` picks tracker's template id, else sink's, else `'default'`; `shouldRefresh(null, d)` true, `(d, d)` false, `(d, null)` false; the three notices.

- [ ] **Step 2: Run, expect failure** — **Step 3: Implement all files** — **Step 4: Tests pass; `pnpm typecheck` and `pnpm build` pass; `.output/chrome-mv3/manifest.json` lists `content_scripts[0].matches` equal to `MATCHES`.**

- [ ] **Step 5: Commit** `feat(extension): ticket page pill and review panel on the page half`

---

### Task 7: Options page (Accounts and Templates)

**Files:**
- Create: `apps/extension/entrypoints/options/index.html`, `apps/extension/entrypoints/options/main.tsx`, `apps/extension/entrypoints/options/App.tsx`, `apps/extension/entrypoints/options/Accounts.tsx`, `apps/extension/entrypoints/options/Templates.tsx`, `apps/extension/components/Field.tsx`, `apps/extension/components/Toast.tsx`, `apps/extension/utils/account-form.ts`
- Test: `apps/extension/test/account-form.test.ts`

**Interfaces:**
- Produces in `account-form.ts` (pure): `export function initialSettings(fields: readonly FieldSpec[]): Record<string, string>` (first option for selects, `''` otherwise; `secret` fields omitted); `export function missingRequired(fields: readonly FieldSpec[], settings: Record<string, string>): FieldSpec[]`; `export function newSinkAccount(sink: TaskSink, label: string, settings: Record<string, string>, now: Date): SinkAccount` (`id: newId('snk')`, `label || sink.name`, `credentials: {}`, `defaults: {}`, `createdAt: now.toISOString()`); `export const SAMPLE_TICKET: Ticket` (a complete neutral sample for the template preview, `source: 'sample'`, `instance: 'tracker.example'`, key `ABC-123`).
- Accounts tab: "Task apps" section lists `sinkAccounts` as cards (label, `registry.sink(id).name`, delivery `('api' | 'url-scheme' | 'mail')` shown as `API` / `URL scheme` / `Mail`, Test button when `sink.verify`, Edit → label, non-secret `FieldSpec` fields through `Field`, defaults tags/project/template, Remove); "Add <sink.name>" button per `registry.sinks()`; the add form uses `initialSettings`/`missingRequired`/`newSinkAccount`. "Ticket trackers" section lists `trackerAccounts` (label, instance, identity or "Identity unknown (not signed in when last seen)", Defaults → send-to sink, tags, project, template; Forget). Empty states as in the spike, minus the demo link.
- Templates tab: as in the spike, plus a "Carry the ticket's priority over" checkbox; preview via `buildDraft(SAMPLE_TICKET, null, null, selected)`; placeholder table from `PLACEHOLDERS`.
- `App.tsx`: two tabs, `Toast`.

- [ ] **Step 1: Failing tests** for `initialSettings` (select → first option, text → `''`, secret omitted), `missingRequired` (required select with `''` is missing; filled is not), `newSinkAccount` (shape, id prefix `snk_`, label fallback).

- [ ] **Step 2: Run, expect failure** — **Step 3: Implement** — **Step 4: Tests pass; `pnpm typecheck`, `pnpm build` pass; built manifest has `options_ui.page` ending in `options.html` and `open_in_tab: true`.**

- [ ] **Step 5: Commit** `feat(extension): minimal options page for task apps and templates`

---

### Task 8: Demo Jira server and Playwright smoke test

**Files:**
- Copy from the spike: `scripts/demo-server.mjs`, `demo/issue.html`, `demo/board.html` (edit the hint text in `issue.html`: remove mentions of the popup, keyboard shortcut and context menu)
- Create: `apps/extension/e2e/pill.spec.ts`, `apps/extension/playwright.config.ts`
- Modify: root `package.json` (`demo: node scripts/demo-server.mjs`, `e2e: pnpm --filter @t2tm/extension e2e`), `apps/extension/package.json` (`e2e: playwright test`, devDependency `@playwright/test` `1.65.2` exact)

**Interfaces:**
- Produces: `pnpm demo` serves `http://localhost:4173/browse/DEMO-42`; `pnpm e2e` builds, starts the demo server (Playwright `webServer`), launches Playwright's Chromium with `--disable-extensions-except` / `--load-extension` pointing at `.output/chrome-mv3`, and runs the spec.

- [ ] **Step 1: Spec**

`pill.spec.ts`: launch `chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [...] })`; visit `/browse/DEMO-42`; expect the shadow host `t2t-panel` to appear and its pill text to contain `DEMO-42`; click `▾`; expect the panel to show `Checkout button unresponsive on iOS Safari` and the badge `full details`; expect the draft title input value `DEMO-42: Checkout button unresponsive on iOS Safari`. Second test: with no sink account, the panel shows `No task app connected yet.`. Use `PLAYWRIGHT_BROWSERS_PATH` from the nix shell; do not download browsers.

- [ ] **Step 2: Run `nix develop -c pnpm e2e`; expect 2 passed.** If Chromium refuses to load the extension headless, retry with `headless: false` under `xvfb`-less macOS (it opens a window briefly) and record which mode worked in the report.

- [ ] **Step 3: Commit** `test(extension): demo Jira server and Playwright pill smoke test`

---

### Task 9: Docs, ADR 0007 and roadmap

**Files:**
- Create: `docs/adr/0007-page-executes-open-url.md`
- Modify: `docs/adr/README.md` (index line), `AGENTS.md` (layout and commands now real: providers, extension, demo, e2e; remove the "arrive with M2" notes), `README.md` (Status: M2 implemented; how to load the unpacked build from `apps/extension/.output/chrome-mv3`; how to add an OmniFocus account), `docs/ROADMAP.md` (M2 bullet "Decide OmniFocus channel" → "Decided: one app, channel per account (decision 4)"; M2 deliverable marked done 2026-12-30)

- [ ] **Step 1: Write** ADR 0007 (MADR-lite, under 40 lines): context (ADR 0006 says the host executes `open-url`; the background cannot reliably navigate a tab to a custom scheme without `tabs`; the content script can), decision (the page half calls `location.assign`; the background returns the `SendResult` untouched; the panel says delivery cannot be confirmed), consequences (popup-initiated sends in M3 need a tab message or `tabs.update`).

- [ ] **Step 2: Verify** `nix develop -c sh -c 'pnpm typecheck && pnpm test && pnpm build'` still clean; every command listed in AGENTS.md exists in root `package.json`.

- [ ] **Step 3: Commit** `docs: M2 walking skeleton docs, ADR 0007 and roadmap update`
