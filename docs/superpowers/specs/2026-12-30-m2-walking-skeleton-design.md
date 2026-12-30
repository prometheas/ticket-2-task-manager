# M2: walking skeleton (Chrome only)

Short design, 2026-12-30. Work item: GitHub issue 9 (M2). Builds on the M1 spec
(`2026-12-30-m1-core-contracts-design.md`), which stays binding for everything
`@t2tm/core` already decides.

## Intent

The first build the author installs instead of jira-2-omnifocus: open a Jira
Cloud ticket, see a pill, click it, the task lands in OmniFocus. Everything the
spike proved, re-done on the M1 contracts so M3 to M5 extend it instead of
rewriting it.

## Goals

- `packages/providers` with one real source (Jira Cloud) and one real sink
  (OmniFocus), both passing the contract kit.
- `apps/extension` on WXT: content script (pill + review panel), background
  (the only place provider connectors and sinks run), minimal options page.
- One OmniFocus account, channel chosen per account (URL scheme or Mail Drop),
  added on the options page. Jira account auto-discovered on the first ticket
  page, identity from `/rest/api/3/myself` when the tenant allows it.
- Demo Jira server and one Playwright smoke test so the skeleton is exercised
  without a real tenant.

## Non-goals (later milestones)

- Popup, keyboard command, context menu, history, quick-send preference (spike
  extras; M3 or later as the roadmap says).
- Custom Jira hosts UI, credential store, secret settings fields (M3). The
  options form therefore renders non-secret `FieldSpec` kinds only; neither
  provider in M2 declares a `secret` field.
- Firefox and Safari builds (M4). `manifestMatches` already strips ports so the
  M4 manifest generator has nothing to undo.
- GitHub, Things, Todoist, Reminders (M5).

## Approaches considered

1. **Port the spike file by file**, then bend it to the contracts. Fast start,
   but the spike's content script called providers and storage directly and its
   `Msg` union differs from core's; the bending is the whole job.
2. **Rebuild the extension around core's protocol** (chosen). Content script
   runs only the page half and talks to the background through core's `Msg`;
   background owns registry, storage, connectors and `deliver()`. UI components
   are lifted from the spike where they fit. Same amount of code, no second
   design.
3. **Background-only with `scripting.executeScript`** was rejected in M1
   (ADR 0001).

## Design

Package layout: `packages/providers` (`@t2tm/providers`, depends on core only),
`apps/extension` (`@t2tm/extension`, WXT 0.20 + React 19), `scripts/demo-server.mjs`
+ `demo/` (fixture, may name Jira), `apps/extension/e2e/` (Playwright, version
pinned to the flake's `playwright-driver`).

Runtime split, as M1 decided:

- Content script: `registry.detect` → `safeReadPage` → `ticket:resolve` and
  `account:ensure` to the background → mount panel. Uses only
  `runtime.sendMessage` and `storage` (read: sink accounts, templates, prefs).
- Background: `defineHandler` over `ticket:resolve` (merge url/dom/api layers;
  connector failure degrades, never breaks), `account:ensure` (find by
  `trackerAccountKey`, else by (source, instance) when identity unknown, else
  create), `task:send` (`deliver()` only; records last-used sink), `sink:verify`,
  `settings:open` (`runtime.openOptionsPage`, the spike's "Add one" fix).
- `open-url` results are executed by the content script with
  `location.assign(url)`, which the spike proved for `omnifocus:///add` and
  works for `mailto:`. The panel says plainly that delivery cannot be confirmed
  for `url-scheme` and `mail`. ADR 0007 records this refinement of ADR 0006.

Storage (`wxt/utils/storage`, `local:` area): `trackerAccounts`, `sinkAccounts`,
`templates` (fallback `[DEFAULT_TEMPLATE]`), `prefs { lastSinkAccountId? }`.

Manifest: `host_permissions` and content-script `matches` come from
`registry.hostRules()` through `manifestMatches`, so adding a provider never
means editing the manifest by hand. Permissions: `storage` only.

Options page: Accounts (task apps: add from `registry.sinks` via `FieldSpec`
form, edit label/settings/defaults, Test, Remove; trackers: list, defaults,
Forget) and Templates (edit, duplicate, delete, live preview with `buildDraft`,
placeholder table from `PLACEHOLDERS`). No tracker- or app-specific strings in
the extension; names come from the registry.

## Decisions made here (my calls)

- Content script executes `open-url`; background never navigates tabs in M2.
- Tags for OmniFocus: `tags: { shape: 'list' }`; the URL scheme sends them
  comma-joined in `context` (OmniFocus's documented form, to be confirmed
  live), Mail Drop lists them on the note.
- Jira priority mapping: Highest/High → `high`, Medium → `medium`,
  Low/Lowest → `low`, anything else keeps the label with no level.
- Jira identity `externalId` is the Atlassian `accountId`.
- Demo hosts `localhost` and `127.0.0.1` stay in the Jira host rules for M2 so
  the smoke test and manual testing need no custom-host UI.
- Vitest and jsdom declared at the same ranges in every package (`^5.1.0`,
  `^31.0.0`) so the workspace resolves one copy.

## Left to the builder

File names inside `apps/extension` beyond those the plan fixes, CSS details,
exact copy of helper text.
