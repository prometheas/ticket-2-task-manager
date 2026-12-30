# M1: core domain and provider contracts

Status: reviewed, awaiting approval. Tracks GitHub issue 7 (M1). Inputs: `docs/ROADMAP.md` (M1 section and decisions), `docs/SPIKE-NOTES.md`, and the spike code on branch `spike/3-ux-prototype`.

## Intent

Give the extension a provider-neutral core that any ticket tracker and any task app can plug into, where "many accounts per tracker" and "runs in Chrome, Firefox and Safari" are properties of the contracts, not of each provider's diligence. M1 ships `packages/core` as a tested library with no UI. M2 builds the Chrome walking skeleton on it; the spike's Jira, GitHub, OmniFocus, Things, Todoist and Reminders providers are ported in M2 and M5 against these contracts.

## Goals

- A neutral `Ticket` and `TaskDraft` model rich enough for the six spike providers without provider-specific fields.
- A `TicketSource` contract split by runtime: a page half that runs in the tab and a connector half that runs in the background.
- A `TaskSink` contract that runs only in the background and declares structured capabilities the UI can shape forms from.
- An account model keyed by provider and instance, many per provider, with credentials held by reference.
- A mapping layer from ticket to task: templates with placeholders and simple conditionals, plus a defaults chain.
- A contract test kit that every provider runs in its own test file, enforcing the runtime split mechanically.
- One architecture decision record (ADR) per contract decision.

## Non-goals

- No UI, no storage implementation, no browser code. Interfaces for storage and credentials only, with in-memory implementations for tests.
- No provider implementations beyond the fakes the test kit needs.
- No Jira Server/DC, no OAuth. The auth model for those is roadmap decision 6, still open.
- No CI pipeline, lint config or release tooling. Those are the rest of M0 and get their own issue. M1 does create the minimal pnpm workspace it needs (root `package.json` with the `pnpm@10.33.0` pin, `pnpm-workspace.yaml`, `tsconfig.base.json`, Vitest config), since main has none yet; copy the spike's versions.

## Anti-goals

Things that would make M1 a failure even if the tests pass:

- A provider author can write a working source without noticing the page/background split, and it only breaks on Safari.
- The UI has to special-case a provider by id anywhere.
- Adding a second account on the same tracker requires a schema change.
- A capability is a boolean where the UI then has to guess the shape of the value.

## Constraints

- Browser extension runtime: content scripts get `runtime.sendMessage`, `runtime.getURL`, `storage` and `i18n` only. Everything else lives in the background. Safari suspends the background aggressively. See spike notes.
- Cross-browser via WXT, MV3 on Chromium and MV2 on Firefox and Safari. Core must not import `webextension-polyfill` or `#imports`; it is plain TypeScript.
- pnpm monorepo, TypeScript strict with `noUncheckedIndexedAccess`, ESM only, `nix develop` toolchain (see `AGENTS.md`).
- Vitest for tests, jsdom for page-half tests. Both are new dev dependencies in this milestone.

## Approaches considered

1. **Context-agnostic contracts with an injected context** (the spike's way). Providers are pure functions over a `ctx` carrying `fetch` and optionally `document`. Simplest to write and test. Hides the runtime split; the spike's dead "Add one" button came from exactly this.
2. **Split by runtime.** A source has a page half (detect, read the DOM) and a connector half (API fetch, identify). Sinks are background-only. The engine merges page and connector results by fidelity. One more concept for authors; the split is enforced by types and tests rather than remembered.
3. **Background-only with `scripting.executeScript` for DOM reads.** One execution context for all provider code. Adds a round trip per read, depends on per-browser injection behaviour, and Safari is the risk.

**Chosen: 2**, decided 2026-12-30. It encodes the platform lesson, keeps the pill instant on Safari because the page half needs no background round trip, and lets the contract tests assert that page code never touches extension APIs or the network.

## Design

### Package layout

```
packages/core/
  src/
    domain/      ticket.ts, task.ts, account.ts, identity.ts
    contracts/   source.ts, sink.ts, fields.ts, capabilities.ts, results.ts
    engine/      detect.ts, merge.ts, draft.ts, deliver.ts, defaults.ts, protocol.ts
    template/    parse.ts, render.ts, vars.ts
    registry.ts
    index.ts
  testing/       contract kit, fakes, fixtures (published as @t2tm/core/testing)
  test/          core's own unit tests
docs/adr/        0001.. one per decision below
```

`packages/core` has zero runtime dependencies.

### Domain model

`Ticket` is what a source produces. Fields: `source` (source id), `instance` (host), `key`, `title`, `url`, `status?`, `type?`, `priority?: { label: string; level?: PriorityLevel }` where `PriorityLevel = 'low' | 'medium' | 'high'` (the source keeps the tracker's own label for templates and normalises to a level when it can), `assignee?: Identity`, `reporter?: Identity`, `project?: { key, name }`, `labels: string[]`, `description?` (plain text, already flattened by the source), `dueDate?` (ISO date), `fidelity: 'url' | 'dom' | 'api'`, `fetchedAt`.

`TaskDraft` is what the engine hands a sink. Fields: `title`, `note`, `url` (first-class, per spike), `dueDate?`, `tags: string[]`, `project?`, `flagged`, `priority?: PriorityLevel`. `carryPriority` copies `ticket.priority.level` when present. Neutral; sinks drop what they cannot represent and the engine never sends a field the sink's capabilities exclude.

`Identity`: `name`, `email?`, `avatarUrl?`, `externalId?`.

### Accounts

`TrackerAccount`: `id`, `sourceId`, `instance`, `label`, `identity?`, `credentials: Record<string, CredentialRef>` (keyed by the `secret` field's `key`), `settings: Record<string, string>` (non-secret fields only), `defaults: AccountDefaults`, `discoveredAt`, `lastSeenAt?`. Uniqueness is `(sourceId, instance, identity.externalId ?? '')`, so two logins on one Jira host are two accounts, and a host with no identity yet is one.

`SinkAccount`: `id`, `sinkId`, `label`, `credentials`, `settings`, `defaults`, `createdAt`.

`AccountDefaults`: `sinkAccountId?`, `templateId?`, `project?`, `tags?`.

`CredentialRef` is an opaque string. Core defines `CredentialStore { get(ref), set(value): ref, delete(ref) }` and ships `MemoryCredentialStore` for tests. The real store is M3. Provider code never sees a token except through `ctx.credential(fieldKey)` in the connector half or a sink's `send`/`verify`. One `CredentialRef` per `secret` field; the kit asserts no `secret` key ever appears in `settings`.

### Source contract

```ts
interface TicketSource {
  id: string; name: string;
  hosts: HostRule[];                // for manifest matches and detect
  settings: FieldSpec[];            // per-account, e.g. GitHub token
  capabilities: SourceCapabilities; // { api, dom, identity, dueDate, priority, ... }
  page: SourcePage;
  connector: SourceConnector;
}
interface SourcePage {
  detect(url: string, instances: readonly string[]): Detected | null;   // pure, sync
  readPage(detected: Detected, doc: Document): Partial<Ticket>;         // sync, DOM only
}
interface SourceConnector {
  fetchTicket(detected: Detected, ctx: ConnectorContext): Promise<Partial<Ticket>>;
  identify?(instance: string, ctx: ConnectorContext): Promise<Identity | null>;
}
interface ConnectorContext { fetch: typeof fetch; account?: TrackerAccount; credential(fieldKey: string): Promise<string | null>; }
interface SinkContext      { fetch: typeof fetch; credential(fieldKey: string): Promise<string | null>; }
```

`Detected` is `{ instance, key, url }`. The page half receives no context object at all: it cannot fetch, cannot store, cannot message. The connector half receives only `fetch` and credential access.

Merge rule (`engine/merge.ts`): the engine builds a `Ticket` from `detected` at fidelity `url`, overlays `readPage` at `dom`, overlays `fetchTicket` at `api`. Field by field, a higher-fidelity defined value wins; a lower-fidelity value survives where the higher one is undefined. Resulting `fidelity` is the highest layer that contributed `title`.

### Sink contract

```ts
interface TaskSink {
  id: string; name: string;
  settings: FieldSpec[];
  capabilities: SinkCapabilities;
  delivery(account: SinkAccount): Delivery;   // Delivery = 'api' | 'url-scheme' | 'mail'; may depend on a select setting
  send(draft: TaskDraft, account: SinkAccount, ctx: SinkContext): Promise<SendResult>;
  verify?(account: SinkAccount, ctx: SinkContext): Promise<VerifyResult>;
}
type SendResult =
  | { kind: 'created'; url?: string; id?: string }
  | { kind: 'open-url'; url: string }
  | { kind: 'error'; message: string; retryable: boolean };
```

Sinks never open URLs themselves. `open-url` is executed by the host (M2) and the UI tells the user plainly that delivery cannot be confirmed for `url-scheme` and `mail` deliveries (spike learning). `delivery` is a function of the account, not a static property, so one app can offer several channels chosen when the account is added (decided 2026-12-30: OmniFocus is one app with URL scheme or Mail Drop per account, not two apps).

`SinkCapabilities` is structured, not boolean:

```ts
interface SinkCapabilities {
  note: { maxLength?: number } | false;
  url: 'field' | 'in-note' | false;
  dueDate: { time: boolean } | false;
  tags: { shape: 'list' | 'single'; separator?: string } | false;
  project: { shape: 'free-text' | 'pick'; options?(ctx): Promise<Option[]> } | false;
  flag: boolean;
  priority: { levels: 3 | 4 } | false;
}
```

The engine strips or folds fields according to this (for example `url: 'in-note'` means the engine appends the URL to the note and drops `draft.url`), so sinks receive only what they declared.

### Settings fields

`FieldSpec` from the spike, kept: `key`, `label`, `kind: 'text' | 'secret' | 'email' | 'select' | 'url'`, `placeholder?`, `help?`, `required?`, `options?`. Fields of kind `secret` are stored through `CredentialStore`, never in `settings`.

### Mapping layer

`TaskTemplate`: `id`, `name`, `title`, `note`, `tags: string[]`, `carryDueDate`, `carryPriority`. Template language is Mustache-shaped and tiny: `{{var}}`, `{{#var}}…{{/var}}` rendered when `var` is non-empty, `{{^var}}…{{/var}}` when empty. No loops, no helpers, no HTML escaping. Variables come from `template/vars.ts` and are the flattened ticket fields plus `instance`, `source`, `today`.

`engine/defaults.ts` resolves the chain tracker account → sink account → template → built-in, as one pure function with explicit inputs. `engine/draft.ts` composes template rendering and defaults into `buildDraft(ticket, trackerAccount, sinkAccount, template)`, which is what the UI shows for editing. `engine/deliver.ts` owns `deliver(sink, draft, account, ctx)`: it applies capability shaping and then calls `sink.send`. Hosts call `deliver`, never `sink.send`; the kit tests `deliver`, and `TaskSink` is not exported from the package index as a callable surface for hosts, only as a type.

### Host protocol

`engine/protocol.ts` defines the typed messages between page and background so M2 implements both ends against one union: `page:state`, `page:detected`, `ticket:resolve`, `task:send`, `settings:open`, `account:ensure`, `sink:verify`. Core ships types and a `defineHandler` helper only; no transport.

### Registry

`Registry` holds sources and sinks by id, exposes `detect(url, instances)` returning the first page-half match, and rejects duplicate ids at registration. Order of registration is detection priority.

### Contract test kit (`@t2tm/core/testing`)

Exports `sourceContract(source, fixtures)` and `sinkContract(sink, fixtures)` that register Vitest suites. Fixtures: for a source, a list of `{ url, instances, expect: Detected | null }` plus one `{ html, detected, expect: Partial<Ticket> }` and one `{ response, expect }`; for a sink, a list of drafts and a `fetch` stub.

What the kit asserts:

- `detect` is pure: same input, same output, no access to globals (run with `fetch`, `chrome`, `browser`, `document` set to throwing proxies).
- `readPage` touches only the provided `Document` (same proxies) and returns no field outside `Ticket`.
- `fetchTicket` uses only `ctx.fetch`, never a global.
- Merge produces the right `fidelity` for each layer combination.
- `send` never receives a field the sink's capabilities exclude; the kit calls `deliver` with a maximal draft and checks what the sink's `send` is handed.
- `SendResult` shape matches `delivery(account)` for every fixture account (`created` only from `api`, `open-url` only from `url-scheme` or `mail`).
- `settings` keys are unique; `secret` fields have no `placeholder` that looks like a real value.
- The whole source and sink are JSON-serialisable minus functions, so the options UI can render them without executing provider code.

Fakes: `fakeSource` and `fakeSink` in `testing/fakes.ts`, which also serve as the executable example for provider authors.

### ADRs

`docs/adr/` in MADR-lite form (context, decision, consequences, status), one each: 0001 runtime split; 0002 fidelity merge; 0003 structured capabilities; 0004 template language; 0005 account identity and credential references; 0006 host-executed delivery for `open-url`.

## Decisions made in this document (my calls, correct me)

- Template conditionals in M1, Mustache-shaped sections, nothing more. The spike needed them for the default note on day one.
- `priority` on both `Ticket` and `TaskDraft` from the start; three levels on the draft, sinks map to their own scale.
- Account uniqueness includes `identity.externalId` so two logins on one host are two accounts.
- Credentials by reference with a memory store in M1; the real store is M3.
- Host protocol types live in core even though the transport is M2, so page and background are typed against the same union from the first line of M2.
- Vitest and jsdom added now; the rest of M0's tooling (CI, lint) is a separate issue so M1 is not blocked on it. The minimal workspace files come with M1.
- One credential reference per `secret` field, keyed by field key, not one per account.
- `Ticket.priority` keeps the tracker's label and adds an optional normalised level; the draft carries the level only.
- `deliver()` in core is the only sanctioned way to call a sink, so capability shaping cannot be bypassed by a host.

## Left to the builder

- Exact file and symbol names inside the layout above.
- The proxy mechanism for asserting purity in the test kit.
- Whether `HostRule` is a glob string or a small object; it must round-trip to manifest `matches`.
- How `project.options()` is cached; core only defines the signature.
- Order of ADRs and their wording.
