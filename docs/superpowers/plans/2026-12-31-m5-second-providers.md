# M5 Second Provider Pair Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a GitHub Issues source and an Apple Reminders sink (Shortcut and iCloud CalDAV channels), fakes for both on the demo server, and a provider authoring guide.

**Architecture:** Providers live in `packages/providers` and reach the world only through `ctx.fetch` and `ctx.credential`. One core contract fix lets `api` sinks declare the origins they call, so the manifest's `host_permissions` can cover iCloud without running the content script there. The demo server grows a GitHub fake and a CalDAV fake so e2e exercises the real `created` path.

**Tech Stack:** TypeScript 7, Vitest 5, Playwright 1.65, WXT 0.21, Node 26 (`node:http` demo server). Run everything as `nix develop -c pnpm ...` from the worktree.

**Spec:** `docs/superpowers/specs/2026-12-31-m5-second-providers-design.md`

## Global Constraints

- A provider touches only `packages/providers` plus its registry entry; the one core change is Task 1 (spec: Constraints).
- Providers never read globals: network through `ctx.fetch` only, secrets through `ctx.credential(key)` only (the contract kit's purity checks enforce it).
- Secrets never appear in logs, error messages or account settings.
- App-specific password help text states: what it covers (Calendar, Contacts and Mail for the Apple Account), that it is stored unencrypted on this device, and where to revoke it (account.apple.com, Sign-In and Security).
- Shortcut payload keys exactly `title, notes, due, list, flagged, url, tags`; `due` and `list` absent when empty.
- VTODO: `PRODID:-//prometheas//ticket-2-task-manager//EN`, CRLF line ends, RFC 5545 escaping, 75-octet folding.
- Conventional commits with a body and footer `Refs: #17`; no agent attribution lines beyond what the operator's tooling requires.
- No `chrome.*`; content script stays on the page half; no browser APIs in providers.
- Typecheck, all unit tests, e2e and `build:all` pass at the end of every task.

## Review Focus

1. A GitHub URL whose owner is a reserved top-level path (`https://github.com/orgs/acme/issues/3`, `https://github.com/settings/...`): detect must answer null, not a ticket named `orgs/acme#3`. Test in Task 2.
2. A CalDAV `displayname` with XML entities (`Work &amp; Home`) or a `<D:href>` that is absolute (`https://p42-caldav.icloud.com/123/calendars/work/`): the parser must decode entities and keep absolute hrefs as they are. Tests in Task 3.
3. A draft with a note that contains `;`, `,`, backslashes and newlines, and a title longer than 75 bytes with non-ASCII: `vtodo` output must unfold and unescape back to the input. Test in Task 3.
4. A named list that does not exist on the server: `send` must not fall back to another list silently; it answers an `error` naming the lists found. Test in Task 3.
5. The content script must not run on icloud.com even though the manifest asks for permission there: `MATCHES` excludes sink hosts. Test in Task 1.

---

### Task 1: Sinks declare the origins they call

**Files:**
- Modify: `packages/core/src/contracts/sink.ts`
- Modify: `packages/core/src/registry.ts`
- Modify: `apps/extension/utils/manifest.ts`
- Create: `docs/adr/0010-sink-host-rules.md`
- Modify: `docs/adr/README.md`
- Test: `packages/core/test/registry.test.ts`, `apps/extension/test/manifest.test.ts`

**Interfaces:**
- Produces: `TaskSink.hosts?: HostRule[]`; `Registry.permissionRules(): HostRule[]` (source `hosts` in registration order, then sink `hosts`, deduplicated); `PERMISSIONS: string[]` exported from `apps/extension/utils/manifest.ts` and used as `host_permissions`. `MATCHES` stays sources only.

- [ ] **Step 1: Write the failing registry tests** in `packages/core/test/registry.test.ts`, next to the `hostRules` test:

```ts
it('permissionRules adds sink hosts after source hosts, deduplicated', () => {
  const registry = new Registry()
    .addSource({ ...fakeSource, hosts: ['https://tickets.example/*', 'https://shared.example/*'] })
    .addSink({ ...fakeSink, id: 'api-sink', hosts: ['https://shared.example/*', 'https://api.tasks.example/*'] })
    .addSink(fakeSink);
  expect(registry.permissionRules()).toEqual([
    'https://tickets.example/*',
    'https://shared.example/*',
    'https://api.tasks.example/*',
  ]);
  expect(registry.hostRules()).toEqual(['https://tickets.example/*', 'https://shared.example/*']);
});
```

- [ ] **Step 2: Run it** — `nix develop -c pnpm --filter @t2tm/core test -- registry` — expect FAIL: `permissionRules is not a function`.

- [ ] **Step 3: Add `hosts?: HostRule[]` to `TaskSink`** with the doc comment `/** Origins an api sink fetches; for the manifest. None for url-scheme or mail. */`, and `permissionRules(): HostRule[]` to `Registry`.

- [ ] **Step 4: Run core tests** — expect PASS.

- [ ] **Step 5: Write the failing manifest test** in `apps/extension/test/manifest.test.ts`:

```ts
it('asks permission for sink hosts without running the content script there', () => {
  expect(PERMISSIONS).toEqual(manifestMatches(registry.permissionRules()));
  expect(buildManifest({ browser: 'chrome', manifestVersion: 3 }).host_permissions).toEqual(PERMISSIONS);
  expect(MATCHES).toEqual(manifestMatches(registry.hostRules()));
});
```

(Import `registry` from `../utils/registry`.) Adjust the existing `shares name, permissions and host permissions` test to compare against `PERMISSIONS`.

- [ ] **Step 6: Run** — `nix develop -c pnpm --filter @t2tm/extension test -- manifest` — expect FAIL on the missing export.

- [ ] **Step 7: Implement** `export const PERMISSIONS: string[] = manifestMatches(registry.permissionRules());` and use it for `host_permissions`. Leave `MATCHES` and the content script untouched.

- [ ] **Step 8: Run extension tests and typecheck** — `nix develop -c pnpm --filter @t2tm/extension test` and `nix develop -c pnpm typecheck` — expect PASS.

- [ ] **Step 9: Write ADR 0010** (`docs/adr/0010-sink-host-rules.md`, same shape as ADR 0006: Status "Accepted, 2026-12-31", Context, Decision, Consequences): a background `fetch` to a server that sends no CORS headers needs a host permission; content scripts must not run on those origins; so sinks declare `hosts`, `permissionRules()` feeds `host_permissions`, `hostRules()` feeds content-script matches. Add the line to `docs/adr/README.md`.

- [ ] **Step 10: Commit**

```bash
git add packages/core apps/extension/utils/manifest.ts apps/extension/test/manifest.test.ts docs/adr
git commit -m "feat(core): let api sinks declare the origins they call" -m "Adds TaskSink.hosts and Registry.permissionRules(); host_permissions now come from permissionRules() while content-script matches stay on source hosts. ADR 0010." -m "Refs: #17"
```

---

### Task 2: GitHub Issues source

**Files:**
- Create: `packages/providers/src/sources/github-issues.ts`
- Modify: `packages/providers/src/index.ts` (export `githubIssues`, `GitHubApiError`; `createRegistry()` adds the source after `jiraCloud`)
- Modify: `apps/extension/entrypoints/options/accounts/AddTrackerForm.tsx` (generic copy)
- Test: `packages/providers/test/github-issues.contract.test.ts`, `packages/providers/test/github-issues.test.ts`, `packages/providers/test/smoke.test.ts`

**Interfaces:**
- Consumes: `TicketSource`, `ConnectorContext`, `Ticket`, `Identity` from `@t2tm/core`.
- Produces: `githubIssues: TicketSource` (`id: 'github'`), `GitHubApiError extends Error { status: number }`, `apiBase(instance: string): string`.

- [ ] **Step 1: Contract test** `github-issues.contract.test.ts` (`// @vitest-environment jsdom`), fixtures: detect `https://github.com/octo/demo/issues/7` → `{ instance: 'github.com', key: 'octo/demo#7', url: 'https://github.com/octo/demo/issues/7' }`; `https://github.com/octo/demo/pull/12?diff=split#x` → key `octo/demo#12`, url without query/hash; `https://github.com/octo/demo` → null; `https://github.com/orgs/acme/issues/3` → null; `http://localhost:4173/octo/demo/issues/7` → instance `localhost:4173`. Page: `<bdi class="js-issue-title"> Checkout fails </bdi><span class="State">Open</span>` → `{ title: 'Checkout fails', status: 'Open' }`. API: the REST shape from the spec with `title`, `state: 'open'`, `user`, `assignee`, `labels`, `milestone.due_on: '2027-01-15T07:00:00Z'`, `body` → expect `title`, `status: 'Open'`, `type: 'Issue'`, `labels`, `dueDate: '2027-01-15'`.

- [ ] **Step 2: Unit tests** `github-issues.test.ts`: detect edge cases above plus a known instance (`instances: ['git.corp.example']`); `apiBase('github.com') === 'https://api.github.com'`, `apiBase('localhost:4173') === 'http://localhost:4173/api/v3'`, `apiBase('git.corp.example') === 'https://git.corp.example/api/v3'`; mapping: PR with `pull_request.merged_at` → `type: 'Pull request'`, `status: 'Merged'`; `state: 'closed'` → `'Closed'`; empty `body` → no `description`; headers carry `Accept`, `X-GitHub-Api-Version: 2022-11-28`, `Authorization: Bearer t` only when `credential('token')` resolves, and `credentials: 'omit'`; 404 → throws `GitHubApiError` with `status 404`; identify with token → `{ name: 'octocat', externalId: '1', avatarUrl }`, without token → null, on 401 → null.

- [ ] **Step 3: Run both** — expect FAIL (module missing).

- [ ] **Step 4: Implement** `github-issues.ts` per the spec's GitHub section. Reserved owners that end detection: `orgs, settings, marketplace, explore, topics, sponsors, notifications, login, features, pricing, about, apps`. Follow `jira-cloud.ts` for structure (`toIdentity`, `toTicket`, `getJson`).

- [ ] **Step 5: Run** providers tests — expect PASS.

- [ ] **Step 6: Registry and smoke test**: `createRegistry()` sources `['jira', 'github']`; update `smoke.test.ts` accordingly.

- [ ] **Step 7: Options copy**: in `AddTrackerForm.tsx` replace the Atlassian-only message with `` `${source.name} sites must match ${source.hosts.filter((h) => !/localhost|127\.0\.0\.1/.test(h)).join(', ')}.` `` and the `e.g. acme.atlassian.net` hint with the first non-local host rule's host (`acme.atlassian.net` becomes `*.atlassian.net`, GitHub shows `github.com`). Keep `account-form.test.ts` passing.

- [ ] **Step 8: Typecheck, full test run, build** — `nix develop -c pnpm typecheck && nix develop -c pnpm test && nix develop -c pnpm build` — expect PASS; the built manifest's `host_permissions` includes `https://github.com/*`.

- [ ] **Step 9: Commit** — `feat(providers): GitHub Issues source` with body (detection, API, token, identity, options copy) and `Refs: #17`.

---

### Task 3: Apple Reminders sink

**Files:**
- Create: `packages/providers/src/sinks/apple-reminders.ts`, `packages/providers/src/sinks/caldav.ts`, `packages/providers/src/sinks/vtodo.ts`
- Modify: `packages/providers/src/index.ts` (export `appleReminders`, `vtodo`, `reminderPayload`; `createRegistry()` adds the sink after `omnifocus`)
- Test: `packages/providers/test/apple-reminders.contract.test.ts`, `apple-reminders.test.ts`, `caldav.test.ts`, `vtodo.test.ts`, `smoke.test.ts`

**Interfaces:**
- Consumes: `TaskSink`, `SinkContext`, `SinkAccount`, `TaskDraft`, `SendResult`, `VerifyResult` from `@t2tm/core`; `qs` from `./url-scheme`.
- Produces:
  - `vtodo(draft: TaskDraft, meta: { uid: string; now: Date }): string` and `escapeText(s: string): string`, `fold(line: string): string` in `vtodo.ts`.
  - `caldav.ts`: `export interface CalDavList { name: string; href: string }`; `export class CalDavError extends Error { status: number }`; `discover(server: string, auth: string, fetch: typeof fetch): Promise<CalDavList[]>`; `putTodo(href: string, auth: string, body: string, fetch: typeof fetch): Promise<void>` (throws `CalDavError` on non-2xx); `basicAuth(user: string, password: string): string`; `parseHrefs(xml: string, prop: string, base: string): string[]`; `parseLists(xml: string, base: string): CalDavList[]`.
  - `apple-reminders.ts`: `DEFAULT_SHORTCUT = 'Add Reminder from Ticket'`, `DEFAULT_SERVER = 'https://caldav.icloud.com'`, `reminderPayload(draft, defaultList?)`, `appleReminders: TaskSink`.

- [ ] **Step 1: `vtodo.test.ts`** — fixed `uid: 't2tm-1'`, `now: new Date('2026-12-31T12:00:00Z')`, draft `{ title: 'Fix login', note: 'Line one;\nLine, two\\', url: 'https://x.test/t/1', dueDate: '2027-01-15', tags: ['work', 'bug'], project: 'Work', flagged: true }` → exact string joined with `\r\n`: `BEGIN:VCALENDAR`, `VERSION:2.0`, `PRODID:-//prometheas//ticket-2-task-manager//EN`, `BEGIN:VTODO`, `UID:t2tm-1`, `DTSTAMP:20261231T120000Z`, `SUMMARY:Fix login`, `DESCRIPTION:Line one\;\nLine\, two\\`, `URL:https://x.test/t/1`, `DUE;VALUE=DATE:20270115`, `CATEGORIES:work,bug`, `PRIORITY:1`, `STATUS:NEEDS-ACTION`, `END:VTODO`, `END:VCALENDAR`, trailing `\r\n`. Second test: a 120-character title with `é` folds so that no line exceeds 75 bytes and continuation lines start with a space; unfolding gives back the escaped line. Third: unflagged, no tags, no due, empty note → no `PRIORITY`, `CATEGORIES`, `DUE`, `DESCRIPTION` lines.

- [ ] **Step 2: `caldav.test.ts`** — `parseHrefs` on an iCloud-shaped multistatus (`<D:current-user-principal><D:href>/123/principal/</D:href>` with base `https://caldav.icloud.com/`) → `['https://caldav.icloud.com/123/principal/']`; absolute hrefs kept; `parseLists` with two responses, one `VEVENT`-only and one `VTODO` whose displayname is `Work &amp; Home` → `[{ name: 'Work & Home', href }]`; `discover` with a `fetch` stub that records `{ url, method, headers.Depth, headers.Authorization }` per call makes exactly 3 requests with `Depth` `0, 0, 1` and the auth header on each; `putTodo` sends `PUT` with `If-None-Match: *`, `Content-Type: text/calendar; charset=utf-8`, resolves on 201 and 204, throws `CalDavError(412)` otherwise.

- [ ] **Step 3: `apple-reminders.test.ts`** — `reminderPayload` key set and omissions; Shortcut `send` URL starts with `shortcuts://run-shortcut?name=Add%20Reminder%20from%20Ticket&input=text&text=` and the decoded `text` parses back to the payload; `delivery` per channel; CalDAV `send` with a stubbed `fetch` serving the discovery fixtures and accepting PUT → `{ kind: 'created', id: <uid> }` and the PUT url is under the `Work` list when `draft.project === 'Work'`; `project: 'Nope'` → `{ kind: 'error', retryable: false }` whose message contains `Reminders, Work` and no PUT made; 401 from discovery → error message `Apple Account or app-specific password rejected.`; missing password → error naming `App-specific password`; `verify` on the Shortcut channel → ok with the Shortcut name; CalDAV verify → `Found 2 reminder lists: Reminders, Work.`; zero VTODO lists → ok false with the "Upgraded iCloud Reminders" message. Assert via `deliver` that the password never appears in any result message.

- [ ] **Step 4: Contract test** `apple-reminders.contract.test.ts`: accounts for both channels (CalDAV account with `appleId` set and a `credentials: { appPassword: 'cred_x' }` ref), `fetch` stub serving discovery and PUT.

- [ ] **Step 5: Run all four** — expect FAIL (modules missing).

- [ ] **Step 6: Implement** `vtodo.ts`, `caldav.ts`, `apple-reminders.ts` per the spec's Reminders section. UID: `t2tm-${crypto.randomUUID()}` (crypto is allowed by the purity globals; check `packages/core/testing/purity.ts` and, if `crypto` is on the throwing list, take `uid` from `ctx`-free `Date.now()` plus `Math.random()` is also banned — then use a counter plus the draft url hashed; read the list first).

- [ ] **Step 7: Run** providers tests — expect PASS. Registry: `createRegistry().sinks()` → `['omnifocus', 'apple-reminders']`; update `smoke.test.ts`.

- [ ] **Step 8: Typecheck, full tests, build** — expect PASS; built manifest `host_permissions` includes `https://caldav.icloud.com/*` and `https://*.icloud.com/*`, and the content script `matches` does not.

- [ ] **Step 9: Commit** — `feat(providers): Apple Reminders sink with Shortcut and iCloud CalDAV channels`, body covering the two channels, the VTODO mapping (flag → PRIORITY 1), the verify-as-probe design and the password caveat, `Refs: #17`.

---

### Task 4: Demo server fakes for GitHub and CalDAV, e2e

**Files:**
- Modify: `scripts/demo-server.mjs` (router only)
- Create: `scripts/demo/jira.mjs`, `scripts/demo/github.mjs`, `scripts/demo/caldav.mjs`, `demo/github-issue.html`
- Create: `apps/extension/e2e/matrix.spec.ts`
- Modify: `AGENTS.md` layout lines for `scripts/demo/` and `demo/`

**Interfaces:**
- Consumes: the extension's options page flow from `accounts.spec.ts` (sink add form, Set secret, Test button) and `pill.spec.ts` (`t2t-panel`, send button).
- Produces: each fake exports `handle(url: URL, req, res): boolean`. Routes per the spec's Demo server section. Server log line names all three fakes.

- [ ] **Step 1: Split the server**: move the Jira handlers into `scripts/demo/jira.mjs` unchanged in behaviour; `demo-server.mjs` tries `jira`, `github`, `caldav` in turn, then 404. Run `nix develop -c pnpm e2e` — expect the existing 7 tests PASS.

- [ ] **Step 2: GitHub fake**: `demo/github-issue.html` with `<bdi class="js-issue-title">{{TITLE}}</bdi>` and `<span class="State">{{STATE}}</span>`, a short note that it stands in for github.com; issue `octo/demo#7` "Checkout button unresponsive on iOS Safari", `open`, labels `bug, frontend`, milestone due `2027-01-15T07:00:00Z`, body text; `/api/v3/user` 401 without `Authorization`, else `{ id: 1, login: 'demo-user', avatar_url }`.

- [ ] **Step 3: CalDAV fake**: in-memory `Map` of list href → items; PROPFIND answers for `/caldav/`, `/caldav/principal/`, `/caldav/home/` (lists `Reminders` and `Work`, both with `<C:comp name="VTODO"/>`, plus a `Calendar` list with VEVENT only, so the client has to filter); `PUT /caldav/home/<list>/<name>.ics` → 201 and stores; `GET /caldav/home/<list>/` → JSON `{ items: [{ href, body }] }`; 401 when `Authorization` is missing; 404 for unknown lists.

- [ ] **Step 4: e2e `matrix.spec.ts`** (serial, one context): (a) `/octo/demo/issues/7` shows the pill `octo/demo#7` and the panel title `Checkout button unresponsive on iOS Safari`; (b) on the options page add an Apple Reminders destination, channel CalDAV, server `http://localhost:4173/caldav/`, Apple Account email `demo@example.com`, then Set the app-specific password `app-pass-1234`; Test → notice `Found 2 reminder lists: Reminders, Work.`; (c) from the GitHub page send with the Reminders account: notice `Created in Apple Reminders.`; `GET /caldav/home/reminders/` via `page.request` has one item whose body contains `SUMMARY:` and the title and `URL:http://localhost:4173/octo/demo/issues/7`.

- [ ] **Step 5: Run** `nix develop -c pnpm e2e` — expect all PASS (7 existing plus 3).

- [ ] **Step 6: AGENTS.md layout**: `scripts/demo/` (jira, github, caldav fakes) and `demo/` (pages) lines; the demo server log line.

- [ ] **Step 7: Commit** — `feat(demo): GitHub and CalDAV fakes on the demo server, matrix e2e`, `Refs: #17`.

---

### Task 5: Provider authoring guide

**Files:**
- Create: `docs/PROVIDERS.md`
- Modify: `AGENTS.md` (layout line, pointer under "Maintaining this file and the docs")

- [ ] **Step 1: Write `docs/PROVIDERS.md`** with these sections, each grounded in the code as it stands after Tasks 1 to 4 (read the files, do not paraphrase from memory): Where providers live and the M5 rule; A source: `page` (pure, DOM only) and `connector` (network, credentials), `hosts`, `settings`, `capabilities`, what `detect` must return, `readPage` selectors, `fetchTicket` and `identify`; A sink: `settings` and channels, `capabilities` and what `shapeDraft` strips, `delivery` and `SendResult` rules (ADR 0006), `hosts` for api sinks (ADR 0010), `verify`; Secrets (`kind: 'secret'`, `ctx.credential`, never in settings or messages, ADR 0008); The contract kit (`sourceContract`, `sinkContract`, purity, what the fixtures must contain); Registry entry and the smoke test; Demo server fake and e2e; Smoke checklist row; Docs to touch (README, ROADMAP, AGENTS.md layout); the Apple Reminders Shortcut recipe (the eight numbered steps from the spike README, payload keys, the `shortcuts run` test command).

- [ ] **Step 2: Check every path and symbol named in the guide exists** — `grep` each `packages/...` path and exported name; fix any that do not.

- [ ] **Step 3: Commit** — `docs: provider authoring guide`, `Refs: #17`.

---

### Task 6: Docs truthful: README, ROADMAP, smoke checklist, memory of the CalDAV check

**Files:**
- Modify: `README.md`, `docs/ROADMAP.md`, `docs/SMOKE-CHECKLIST.md`

- [ ] **Step 1: README**: Status says M5 is implemented: Jira Cloud and GitHub Issues to OmniFocus and Apple Reminders. "What works" gains GitHub (optional token) and Reminders with its two channels; "Not there yet" drops "Other trackers and task apps" for "Linear, Todoist, Things; GitHub Enterprise". Try-it steps: adding GitHub (visit an issue, or add `github.com`), adding Reminders (Shortcut: build it from `docs/PROVIDERS.md`; CalDAV: app-specific password, with the caveat paragraph: covers Calendar, Contacts and Mail for the Apple Account, stored unencrypted, revoke at account.apple.com; and the sanity note that upgraded iCloud Reminders may not be reachable, Test tells you). Demo: `http://localhost:4173/octo/demo/issues/7`.

- [ ] **Step 2: ROADMAP**: M5 rewritten to what shipped (GitHub Issues source; Apple Reminders sink with Shortcut and CalDAV channels; `TaskSink.hosts` and ADR 0010; demo fakes; `docs/PROVIDERS.md`); decision 5 becomes: "Apple Reminders ships with two channels (2026-12-31): the Shortcuts bridge (default) and iCloud CalDAV. Whether CalDAV reaches upgraded iCloud Reminders lists is unverified; the CalDAV account's Test reports what it finds. Record the result here after the first real-account test." Keep every other line.

- [ ] **Step 3: Smoke checklist**: per browser add check 7 "The pill appears on `http://localhost:4173/octo/demo/issues/7` with `octo/demo#7`"; check 8 "Add Apple Reminders, channel Shortcut, send from DEMO-42: the browser asks to open Shortcuts"; check 9 "Add Apple Reminders, channel iCloud CalDAV, server `http://localhost:4173/caldav/`, any email, Set a password, Test: `Found 2 reminder lists`". Safari note: grant the extension access to icloud.com when asked. Results table gains the rows.

- [ ] **Step 4: Full verification** — `nix develop -c pnpm typecheck && nix develop -c pnpm test && nix develop -c pnpm e2e && nix develop -c pnpm build:all` — expect PASS; record the counts.

- [ ] **Step 5: Commit** — `docs: M5 status in README, roadmap and smoke checklist`, `Refs: #17`.
