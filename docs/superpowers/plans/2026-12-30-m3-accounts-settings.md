# M3 Accounts and Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Multi-account Jira Cloud that is correct and a settings page that needs no docs, on top of a persistent, background-owned credential store exercised by an optional Jira API token.

**Architecture:** Core gains two protocol messages (`account:secret`, `account:remove`) and a one-line engine fix; the extension gains a `LocalCredentialStore` over `storage.local`, a write lock in the background, per-account connector contexts, and options-page editing for both account kinds including write-only secret fields. Jira Cloud declares `email` + `apiToken` settings and uses Basic auth when both exist. Playwright proves two demo instances become two accounts.

**Tech Stack:** TypeScript strict, pnpm workspace, WXT 0.20 + React 19, Vitest 5 + jsdom + `wxt/testing/fake-browser`, Playwright 1.65.2 (Chromium channel), nix dev shell (`nix develop -c <cmd>`).

**Spec:** `docs/superpowers/specs/2026-12-30-m3-accounts-settings-design.md`

## Global Constraints

- Core changes are additive: no existing export changes shape; every M1/M2 test and the contract kit pass unchanged.
- Secrets live only in `storage.local` item `local:credentials` (`Record<string, string>`), keyed by `CredentialRef` of the form `cred_<uuid>`. Never in account records, never in `sync`, never returned to a page or rendered in the options UI. Only the background reads them. Removing an account deletes its credentials.
- Provider code reads a secret only through `ctx.credential(fieldKey)`.
- Account list writes (`trackerAccounts`, `sinkAccounts`, `credentials`, `prefs`) happen only in the background, serialized through one lock.
- Instance hosts are lowercase at entry and compared lowercase.
- `browser.*` via `#imports`; no `chrome.*`. Content script stays on the page half (AGENTS.md).
- Jira Cloud only: hosts stay `https://*.atlassian.net/*`, `http://localhost/*`, `http://127.0.0.1/*`.
- Commands: `nix develop -c pnpm typecheck|test|build|e2e`, from the worktree. Stop any running `pnpm demo` before `pnpm e2e`.
- Commits: conventional, body, footer `Refs: #11`, trailer `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`.

## Review Focus

1. Two accounts on one Jira site (two logins) with different tokens: the fetch uses the most recently seen account's token. Pinned in Task 4 (`ticket:resolve` picks by `lastSeenAt`).
2. Forgetting an account that is a tracker default or the last-used sink: the panel still sends. Pinned in Task 4 (`account:remove` clears `prefs.lastSinkAccountId`) and the existing `pickDefaultSink` test.
3. Replacing a secret deletes the old ref only after the account record was saved, so a failed save never leaves an account pointing at a deleted credential. Pinned in Task 4.
4. Adding a host outside the Jira host rules (e.g. `jira.company.com`) is refused with a plain message. Pinned in Task 5 (`instanceAllowed`).
5. An email with non-Latin1 characters makes `btoa` throw: the request falls back to the browser session rather than failing. Pinned in Task 2.

---

### Task 1: Core protocol messages and URL dedupe

**Files:**
- Modify: `packages/core/src/engine/protocol.ts`
- Modify: `packages/core/src/engine/deliver.ts`
- Test: `packages/core/test/` (the existing protocol and deliver test files; create `protocol.test.ts` / `deliver.test.ts` only if none covers them)

**Interfaces:**
- Produces: `Msg` gains
  `{ type: 'account:secret'; kind: 'tracker' | 'sink'; accountId: string; fieldKey: string; value: string | null }` and
  `{ type: 'account:remove'; kind: 'tracker' | 'sink'; accountId: string }` and
  `{ type: 'account:upsert'; kind: 'tracker'; account: TrackerAccount } | { type: 'account:upsert'; kind: 'sink'; account: SinkAccount }`. All three reply `{ ok: true }` (the existing `ReplyFor` fall-through; do not edit `ReplyFor`).| 'sink'; accountId: string }`. Both reply `{ ok: true }` (the existing `ReplyFor` fall-through; do not edit `ReplyFor`).
- Produces: `shapeDraft` no longer appends the URL when `caps.url === 'in-note'` and `shaped.note.includes(shaped.url)`.

- [ ] **Step 1: Failing tests**

```ts
it('account:secret and account:remove reply ok through defineHandler', async () => {
  const handle = defineHandler({
    'account:secret': async () => ({ ok: true }),
    'account:remove': async () => ({ ok: true }),
    'account:upsert': async () => ({ ok: true }),
  });
  await expect(handle({ type: 'account:secret', kind: 'tracker', accountId: 'a', fieldKey: 'apiToken', value: 'x' })).resolves.toEqual({ ok: true });
  await expect(handle({ type: 'account:remove', kind: 'sink', accountId: 'a' })).resolves.toEqual({ ok: true });
  await expect(handle({ type: 'account:upsert', kind: 'sink', account: sinkAccount })).resolves.toEqual({ ok: true });
});

it('does not append the url when the note already contains it', () => {
  const draft = { title: 't', note: 'https://x/browse/A-1\n\nbody', url: 'https://x/browse/A-1', tags: [], flagged: false } as TaskDraft;
  expect(shapeDraft(draft, inNoteCaps).note).toBe('https://x/browse/A-1\n\nbody');
});
it('still appends the url when the note lacks it', () => {
  expect(shapeDraft({ ...draft, note: 'body' }, inNoteCaps).note).toBe('body\n\nhttps://x/browse/A-1');
});
```
(`inNoteCaps`: the OmniFocus-like capabilities with `url: 'in-note'`, `note: {}`, `tags: { shape: 'list' }`.)

- [ ] **Step 2: Run, expect FAIL** (`nix develop -c pnpm --filter @t2tm/core test`): type error on the new message types; note assertion differs.
- [ ] **Step 3: Implement** the two `Msg` members and the `includes` guard in `shapeDraft`.
- [ ] **Step 4: Run, expect PASS**; `nix develop -c pnpm typecheck` clean across the workspace (the extension's `Handlers` stays optional-keyed, so no handler is required yet).
- [ ] **Step 5: Commit** `feat(core): account secret and remove messages; no duplicate url in notes`.

### Task 2: Jira Cloud optional API token

**Files:**
- Modify: `packages/providers/src/sources/jira-cloud.ts`
- Test: `packages/providers/test/jira-cloud.test.ts`

**Interfaces:**
- Consumes: `ConnectorContext.credential(fieldKey)`, `ConnectorContext.account?.settings`.
- Produces: `jiraCloud.settings` =
  `[{ key: 'email', label: 'Atlassian account email', kind: 'email', help: 'Only needed together with an API token.' }, { key: 'apiToken', label: 'API token', kind: 'secret', help: 'Optional. Create one at id.atlassian.com under Security. Used instead of your browser session.' }]`.
- Produces: `authHeaders(email: string | undefined, token: string | null): { headers: Record<string, string>; credentials: RequestCredentials }` (module-private, exported for tests as `jiraAuth`): with both → `{ headers: { Authorization: 'Basic ' + btoa(`${email}:${token}`) }, credentials: 'omit' }`; otherwise `{ headers: {}, credentials: 'include' }`; if `btoa` throws (non-Latin1), the session form.

- [ ] **Step 1: Failing tests**

```ts
it('declares email and apiToken settings', () => {
  expect(jiraCloud.settings.map((f) => [f.key, f.kind])).toEqual([['email', 'email'], ['apiToken', 'secret']]);
});
it('uses Basic auth and omits cookies when email and token are present', async () => {
  const fetch = vi.fn(async () => new Response(JSON.stringify(issue)));
  const ctx = { fetch, account: { ...account, settings: { email: 'a@b.c' } }, credential: async (k: string) => (k === 'apiToken' ? 'tok' : null) };
  await jiraCloud.connector.fetchTicket(detected, ctx);
  const init = fetch.mock.calls[0][1];
  expect(init.headers.Authorization).toBe(`Basic ${btoa('a@b.c:tok')}`);
  expect(init.credentials).toBe('omit');
});
it('uses the browser session without a token', ...)   // credentials 'include', no Authorization
it('uses the browser session when the token has no email', ...)
it('falls back to the session when the email is not Latin-1', () => {
  expect(jiraAuth('ü@b.c', 'tok')).toEqual({ headers: {}, credentials: 'include' });
});
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** `jiraAuth` and use it in `getJson` (merge `Accept` with the auth headers); `identify` goes through `getJson` already.
- [ ] **Step 4: Run, expect PASS**, including the existing `sourceContract` suite.
- [ ] **Step 5: Commit** `feat(providers): optional Jira API token login`.

### Task 3: Credential store and write lock

**Files:**
- Create: `apps/extension/utils/credentials.ts`
- Create: `apps/extension/utils/lock.ts`
- Test: `apps/extension/test/credentials.test.ts`, `apps/extension/test/lock.test.ts`

**Interfaces:**
- Produces: `export const credentials = storage.defineItem<Record<string, string>>('local:credentials', { fallback: {} })`.
- Produces: `export class LocalCredentialStore implements CredentialStore` with `get(ref)`, `set(value)` (ref = `` `cred_${crypto.randomUUID()}` `` as `CredentialRef`), `delete(ref)`.
- Produces: `export function credentialResolver(store: CredentialStore, account: { credentials: Record<string, CredentialRef> } | undefined): (fieldKey: string) => Promise<string | null>`.
- Produces: `export function createLock(): <T>(fn: () => Promise<T>) => Promise<T>` — calls run one at a time in call order; a rejection propagates to its caller and does not block later calls.

- [ ] **Step 1: Failing tests**

```ts
// credentials.test.ts (fakeBrowser.reset() in beforeEach)
it('set returns a cred_ ref and get round-trips', ...)            // ref matches /^cred_[0-9a-f-]{36}$/; value never equals ref
it('stores values under local:credentials, not elsewhere', ...)    // (await credentials.getValue())[ref] === 'secret'
it('delete removes the value; unknown ref reads null', ...)
it('resolver returns the value for a known field and null otherwise', ...) // account.credentials = { apiToken: ref }
it('resolver without an account returns null', ...)
// lock.test.ts
it('runs calls in order, one at a time', ...)       // two calls with deferred promises; second starts only after first resolves
it('a rejection does not block the next call', ...)
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(extension): local credential store and write lock`.

### Task 4: Background handlers for secrets, removal, account selection

**Files:**
- Modify: `apps/extension/utils/handlers.ts`
- Modify: `apps/extension/entrypoints/background.ts`
- Test: `apps/extension/test/handlers.test.ts`

**Interfaces:**
- Consumes: Task 1 messages; Task 3 `LocalCredentialStore`, `credentialResolver`, `createLock`; Task 2 Jira token path.
- Produces: `HandlerDeps` gains `credentials: CredentialStore`. `background.ts` passes `new LocalCredentialStore()`.
- Produces (module-private): `ctxFor(account?)` → `{ fetch, account, credential: credentialResolver(deps.credentials, account) }`; `const locked = createLock()`.
- Behavior:
  - `account:ensure`: `instance = instance.toLowerCase()`; body under `locked`.
  - `ticket:resolve`: account = accounts on `(sourceId, instance.toLowerCase())` sorted by `byLastSeen`, first; `ctx = ctxFor(account)`.
  - `account:secret`: under `locked`; list by `kind`; account not found → `throw new Error('Account not found.')`; `value !== null` → `newRef = await store.set(value)`, `credentials[fieldKey] = newRef`; `null` → delete the key; save list; then `if (oldRef) await store.delete(oldRef)`; reply `{ ok: true }`.
  - `account:upsert`: under `locked`; list by `kind`; replace the record with the same `id`, or append when absent; the stored record's `credentials` win over the incoming ones (the options page never owns refs); reply `{ ok: true }`.
  - `account:remove`: under `locked`; remove the record; `await store.delete(ref)` for each of its credential refs; for `kind === 'sink'`, clear `prefs.lastSinkAccountId` when it equals the id; reply `{ ok: true }`.
  - `task:send` / `sink:verify`: `ctxFor(account)`; the prefs write in `task:send` under `locked`.

- [ ] **Step 1: Failing tests** (extend the existing file; `deps.credentials = new LocalCredentialStore()`)

```ts
it('account:secret stores a ref on the account and the value in credentials', ...)   // account.credentials.apiToken matches /^cred_/; credentials item has the value; account.settings has no token
it('account:secret replaces: old ref gone after the new one is saved', ...)
it('account:secret with null clears the field and deletes the ref', ...)
it('account:secret on a missing account throws Account not found.', ...)
it('account:upsert replaces a record and keeps the stored credentials', ...)   // incoming has credentials: {}; stored has apiToken ref; result keeps the ref and takes the new label
it('account:upsert appends a new record', ...)
it('account:remove deletes the record and its credentials', ...)
it('account:remove of the last-used sink clears prefs.lastSinkAccountId', ...)
it('ticket:resolve uses the most recently seen account on the instance', ...)  // two accounts; newer has apiToken + email; fetch sees Authorization
it('account:ensure treats ACME.atlassian.net and acme.atlassian.net as one account', ...)
it('concurrent account:ensure calls produce one account', ...)   // Promise.all of two ensures for one instance → length 1
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS**; typecheck clean; `pnpm build` OK.
- [ ] **Step 5: Commit** `feat(extension): background owns secrets, removal and account selection`.

### Task 5: Options page account editing

**Files:**
- Create: `apps/extension/components/SecretField.tsx`
- Modify: `apps/extension/components/Field.tsx`
- Modify: `apps/extension/entrypoints/options/Accounts.tsx`
- Modify: `apps/extension/utils/account-form.ts`
- Test: `apps/extension/test/account-form.test.ts`

**Interfaces:**
- Consumes: `registry.hostRules()`, `hostRuleMatches` from core, `sendToBackground` with `account:upsert`, `account:secret`, `account:remove`, `account:ensure`. Every account write from the options page (label, settings, defaults, new sink account) goes through `account:upsert`; the `useStorage` setters for `trackerAccounts` and `sinkAccounts` are no longer used (the hook still reads them).
- Produces (`account-form.ts`):
  - `normalizeInstance(input: string): string | null` — trim; prepend `https://` when no `://`; return `new URL(...).host.toLowerCase()`; `null` when empty or unparsable.
  - `instanceAllowed(instance: string, rules: readonly HostRule[]): boolean` — some rule matches `https://${instance}/` or `http://${instance}/`.
  - `relativeTime(iso: string, now: Date): string` — `'just now'` under 60 s, `'N min ago'`, `'N h ago'`, `'N d ago'`.
- Produces (`SecretField`): props `{ spec: FieldSpec; isSet: boolean; onSave(value: string): Promise<void>; onClear(): Promise<void> }`. Shows the label, a badge `Set` / `Not set`, buttons `Replace` (or `Set`) and, when set, `Clear`. Replace opens a `type="password"` input with Save/Cancel; Save calls `onSave` with the typed value; the input is cleared after. Never shows a stored value.
- `Field` renders `SecretField` for `kind === 'secret'` when given `secret: { isSet, onSave, onClear }`, else keeps returning null (the Add forms pass nothing).
- `Accounts.tsx`:
  - `TrackerCard`: `Edit` toggles a form with `NameField`, the source's `settings` (secrets via `SecretField`, wired to `account:secret` with `kind: 'tracker'`), identity line plus `Last seen {relativeTime(lastSeenAt)}`, `DefaultsFields`, and `Forget` guarded by `window.confirm(`Forget ${label}? Its saved token, if any, is deleted too.`)` → `account:remove`.
  - `SinkCard`: secrets via `SecretField` (`kind: 'sink'`); `Remove` guarded by `confirm` → `account:remove`; `Done` shows toast `Saved.`
  - New `AddTrackerForm` under Ticket trackers: a button per `registry.sources()`; a host input with help `e.g. acme.atlassian.net`; on Add: `normalizeInstance` → null shows `Enter a site address.`; `!instanceAllowed` shows `Only Atlassian Cloud sites (*.atlassian.net) are supported for now.`; else `account:ensure` and toast `Added ${account.label}` or `Added ${account.label}. Not signed in there yet.` when `identity` is missing.
  - Secret fields on the Add-sink form: not shown; help line `Tokens can be added after saving.` when the sink has a secret field.

- [ ] **Step 1: Failing tests** (`account-form.test.ts`)

```ts
it.each([
  ['acme.atlassian.net', 'acme.atlassian.net'],
  ['https://ACME.atlassian.net/browse/X-1', 'acme.atlassian.net'],
  ['127.0.0.1:4173', '127.0.0.1:4173'],
  ['   ', null],
  ['not a host', null],
])('normalizeInstance(%s)', (input, expected) => expect(normalizeInstance(input)).toBe(expected));
it('instanceAllowed accepts Atlassian Cloud and the demo hosts', () => { for acme.atlassian.net, localhost:4173, 127.0.0.1:4173 → true });
it('instanceAllowed refuses other hosts', () => expect(instanceAllowed('jira.company.com', rules)).toBe(false));
it.each([[30, 'just now'], [5 * 60, '5 min ago'], [3 * 3600, '3 h ago'], [2 * 86400, '2 d ago']])('relativeTime after %ds', ...);
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** helpers, `SecretField`, `Field` change, `Accounts.tsx` changes. Keep each component under ~120 lines; split `TrackerCard`/`SinkCard`/`AddTrackerForm` into `entrypoints/options/accounts/*.tsx` if `Accounts.tsx` would pass ~300 lines.
- [ ] **Step 4: Run, expect PASS**; typecheck; `pnpm build`.
- [ ] **Step 5: Commit** `feat(extension): edit, add and forget accounts with write-only secrets`.

### Task 6: Templates polish

**Files:**
- Modify: `apps/extension/entrypoints/options/Templates.tsx`
- Modify: `apps/extension/utils/page-flow.ts`
- Test: `apps/extension/test/page-flow.test.ts`

**Interfaces:**
- Produces: `templateSavable(template: TaskTemplate): { ok: true } | { ok: false; reason: string }` — `reason` `'Name is empty.'` when `name.trim() === ''`, else `'Template does not parse.'` when `!templateParses`.
- `Templates.tsx`: `change()` persists only when `templateSavable(next).ok`; a line under the editor reads `Saved` or `Not saved: {reason}`; a `Reset to default` button appears when `selected.id === DEFAULT_TEMPLATE.id` and the stored default differs from `DEFAULT_TEMPLATE`; it writes `DEFAULT_TEMPLATE` back and remounts the editor (key includes a counter).

- [ ] **Step 1: Failing tests**

```ts
it('templateSavable refuses a blank name', () => expect(templateSavable({ ...DEFAULT_TEMPLATE, name: ' ' })).toEqual({ ok: false, reason: 'Name is empty.' }));
it('templateSavable refuses an unclosed section', () => expect(templateSavable({ ...DEFAULT_TEMPLATE, note: '{{#x}}' })).toEqual({ ok: false, reason: 'Template does not parse.' }));
it('templateSavable accepts the default', () => expect(templateSavable(DEFAULT_TEMPLATE)).toEqual({ ok: true }));
```

- [ ] **Step 2: Run, expect FAIL.** · **Step 3: Implement.** · **Step 4: Run, expect PASS**; typecheck.
- [ ] **Step 5: Commit** `feat(extension): template save state and reset to default`.

### Task 7: Playwright accounts flows

**Files:**
- Create: `apps/extension/e2e/fixtures.ts` (the launch/teardown code now in `pill.spec.ts`, plus `optionsUrl(context): Promise<string>` built from `context.serviceWorkers()[0]` or `context.waitForEvent('serviceworker')`: `chrome-extension://<id>/options.html`)
- Modify: `apps/extension/e2e/pill.spec.ts` (use the fixtures)
- Create: `apps/extension/e2e/accounts.spec.ts`

**Interfaces:**
- Consumes: demo server on `127.0.0.1:4173`; both `http://localhost:4173` and `http://127.0.0.1:4173` resolve to it and are distinct Jira instances.

- [ ] **Step 1: Write the tests**

```ts
test('two demo sites become two Jira accounts', ...)   // visit /browse/DEMO-42 on baseURL and on http://127.0.0.1:4173; open options; expect badges 'localhost:4173' and '127.0.0.1:4173'
test('forget removes an account', ...)                  // Edit → Forget, page.once('dialog', d => d.accept()); one tracker card left
test('a site can be added by host', ...)                // AddTrackerForm: type '127.0.0.1:4173' → Add → card with 'Demo User'
test('an API token is stored as a secret', ...)        // Edit → API token Set → type 'tok' → Save → badge 'Set'; the input is gone; page text never contains 'tok' afterwards
```

- [ ] **Step 2: Run** `lsof -nP -iTCP:4173 -sTCP:LISTEN` (must be empty) then `nix develop -c pnpm e2e`. Expected: 7 passed (3 existing + 4 new).
- [ ] **Step 3: Commit** `test(extension): accounts flows end to end`.

### Task 8: Docs and ADR 0008

**Files:**
- Create: `docs/adr/0008-credential-storage.md` (under 40 lines: Status, Context, Decision, Consequences; the policy from Global Constraints; why not `sync`, why not encryption now)
- Modify: `docs/adr/README.md` (index line), `docs/adr/0005-account-identity-and-credential-refs.md` (Consequences: "Delivered in M3, see ADR 0008")
- Modify: `AGENTS.md` (layout: `utils/credentials.ts`, `utils/lock.ts`, `components/SecretField.tsx`, `e2e/fixtures.ts`, `e2e/accounts.spec.ts`; rule: secrets change only through `account:secret`; account lists written only in the background)
- Modify: `README.md` (Status: M3; options page description: add a site, token, forget)
- Modify: `docs/ROADMAP.md` (M3 bullets: Cloud only, OAuth dropped, custom hosts moved to M5 "second providers" or a new line under M6; deliverable "(built 2026-12-30; dogfooding pending)")

- [ ] **Step 1: Write.** · **Step 2: Check** `wc -l docs/adr/0008-credential-storage.md` < 40; every path named in AGENTS.md exists (`ls`). · **Step 3: Commit** `docs: credential storage ADR and M3 notes`.
