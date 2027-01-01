# M5: second provider pair (GitHub Issues, Apple Reminders)

Design, 2026-12-31. Tracked by GitHub issue 17 (the M5 milestone). Follows M4 cross-browser
builds (issue 13, PR 14) and the dependency upgrade (issue 15, PR 16).

## Intent

Prove the provider contracts are neutral by adding a second tracker and a second task app, and
write down how a third is added. The user picked GitHub Issues (over Linear) and Apple Reminders
(over Todoist and Things), both by real use. Reminders was asked for over iCloud CalDAV, with a
safety and sanity check first; the check is recorded below and shapes the design.

## The CalDAV check

Safety. iCloud CalDAV takes Basic auth with an Apple app-specific password. One such password
covers every protocol Apple offers third-party apps (CalDAV, CardDAV, IMAP) for the whole
Apple Account; there is no per-protocol scope. It is revocable at account.apple.com and dies when
the Apple Account password changes. The extension stores it like every other secret, in
`storage.local`, unencrypted (ADR 0008). So it is the most valuable secret the extension has held
so far, and the settings copy must say what it reaches and where to revoke it.

Sanity. Since iOS 13 and macOS Catalina, "upgraded" Reminders live in a private CloudKit store,
and CalDAV clients (BusyCal, Fantastical, 2Do) document losing them: the old VTODO lists on
`caldav.icloud.com` stay reachable but hold migration placeholders. Some 2025-26 tools report that
creating a VTODO on iCloud still works for some accounts. The reports conflict, so whether CalDAV
reaches the user's real lists is unknown until an account is tried.

Consequence for the design: Reminders ships with two channels, chosen per account like OmniFocus.
The Shortcuts bridge from the spike (proven 2026-12-30 by the user) is the default; CalDAV is the
second channel, and its `verify` does the discovery that answers the sanity question per account:
it lists the reminder lists it can reach. The user's own test against iCloud decides roadmap
decision 5; the roadmap records the finding, not a guess.

## Goals

- `github` source in `packages/providers`: detects issue and pull request pages on github.com,
  reads the page, fetches through the REST API with an optional fine-grained personal access
  token, identifies the signed-in user when a token is set.
- `apple-reminders` sink in `packages/providers` with channels `shortcut` (url-scheme delivery,
  payload byte-compatible with the spike's Shortcut recipe) and `caldav` (api delivery, VTODO PUT
  to an iCloud reminder list, `verify` lists reachable lists).
- Both providers pass the contract kit. The registry registers both. The options page offers
  them with no provider-specific code.
- Demo server stands in for GitHub (issue page plus REST) and for a CalDAV server (two lists,
  PUT accepted, stored items readable), so the 2x2 matrix is exercised by e2e and by hand.
- `docs/PROVIDERS.md`: the provider authoring guide.
- Docs truthful: README, AGENTS.md layout, ROADMAP (M5 as shipped, decision 5), smoke checklist,
  one ADR for the contract change below.

## Non-goals

- Linear, Todoist, Things (later milestones, the guide is for them).
- GitHub Enterprise Server hosts, GitHub Projects, PR review comments; identity without a token.
- A Reminders channel through Safari native messaging or EventKit.
- Encrypting the app-specific password (roadmap open decision 9).
- Non-iCloud CalDAV servers in the UI. The sink keeps the server URL as a setting so the demo
  server can be used and so M6 optional host permissions can open it up, but the help text says
  iCloud only; other hosts fail on permissions today.
- Caching CalDAV discovery between sends (three PROPFINDs per send are fine for now).

## Constraints

- A provider touches only `packages/providers` plus its registry entry (roadmap M5 rule). The one
  core change below is a contract fix and gets its own tests and ADR.
- Core contracts otherwise stand: `TicketSource`, `TaskSink`, `SendResult`, capabilities shapes,
  `SinkContext` (`fetch`, `credential`). Sources and sinks reach the network through `ctx.fetch`
  only and never read globals (contract kit purity checks).
- Secrets are read only through `ctx.credential(key)`; never logged, never in an error message,
  never in account settings.
- Secret help text for the app-specific password states: what it covers (Calendar, Contacts and
  Mail for the Apple Account), that it is stored unencrypted on this device, and where to revoke it.
- No `chrome.*`; content script stays on the page half; no browser APIs in providers.
- Commands run as `nix develop -c pnpm ...` from the worktree. Typecheck, unit tests, e2e and
  `build:all` keep passing.

## Approaches considered

1. **Reminders via CalDAV only.** What was asked. Rejected as the only channel: it may reach no
   real list on upgraded accounts, and a sink that can never deliver is worse than none.
2. **Reminders via the Shortcuts bridge only.** Proven, cheap, no secret. Rejected as the only
   channel: it answers nothing about CalDAV, which the user wants settled.
3. **Both channels on one sink, CalDAV verify as the probe (chosen).** Mirrors OmniFocus (URL
   scheme or Mail Drop). The probe lives in the product, so every account answers for itself.
4. **GitHub detection by API only, no page read.** Simpler, but a ticket on a private repo with no
   token would show only its number. Rejected; the page layer costs one selector.

## Decisions

### Core: sinks declare the origins they call

- `TaskSink.hosts?: HostRule[]`: origins an `api` sink fetches. Absent for url-scheme and mail.
- `Registry.permissionRules(): HostRule[]`: source `hosts` plus sink `hosts`, deduplicated.
  `Registry.hostRules()` stays sources only and keeps feeding content-script matches.
- Manifest: `host_permissions` from `permissionRules()`; content script `matches` unchanged.
- ADR 0010 records it: without host permissions a background `fetch` to a server that sends no
  CORS headers fails; content scripts must not run on those origins.

### GitHub source (`packages/providers/src/sources/github-issues.ts`, exported `githubIssues`)

- `id: 'github'`, `name: 'GitHub'`, `hosts: ['https://github.com/*', 'http://localhost/*',
  'http://127.0.0.1/*']` (the local rules are already present for the demo server; the registry
  deduplicates).
- `settings: [{ key: 'token', label: 'Personal access token', kind: 'secret', placeholder:
  'github_pat_…', help: 'Optional. Needed for private repositories and to show who you are.
  A fine-grained token with Issues: read-only is enough.' }]`.
- `capabilities: { api: true, dom: true, identity: true, dueDate: true, priority: false,
  description: true }`.
- `detect(url, instances)`: host must be `github.com`, one of `instances`, or local; path
  `^/([^/]+)/([^/]+)/(issues|pull)/(\d+)`. Returns `{ instance: host, key: 'owner/repo#N',
  url: `${origin}/${owner}/${repo}/${kind}/${N}` }`. Query and hash dropped.
- `readPage`: title from `bdi.js-issue-title, [data-testid="issue-title"], h1 bdi`; status from
  `[data-testid="header-state"], .State`; both trimmed, left out when empty.
- API base: `https://api.github.com` for `github.com`; `${scheme}://${instance}/api/v3` for any
  other instance (demo server; same shape as GitHub Enterprise). Scheme `http` for local hosts.
- `fetchTicket`: `GET {base}/repos/{owner}/{repo}/issues/{N}` (the issues endpoint serves pull
  requests too). Headers `Accept: application/vnd.github+json`, `X-GitHub-Api-Version:
  2022-11-28`, `Authorization: Bearer <token>` when `ctx.credential('token')` is set;
  `credentials: 'omit'`. Non-2xx throws `GitHubApiError(status)`.
- Mapping: `title`; `type` `'Pull request'` when `pull_request` is present else `'Issue'`;
  `status` `'Merged'` when `pull_request.merged_at` is set, else `'Open'` or `'Closed'` from
  `state`; `assignee` and `reporter` from `assignee` and `user` (`name: login`, `avatarUrl`,
  `externalId: String(id)`); `labels` names; `project: { key: repo, name: 'owner/repo' }`;
  `description: body` when non-empty; `dueDate` from `milestone.due_on` (first 10 chars).
- `identify`: `GET {base}/user` with the token; null without a token or on any failure.
- api.github.com answers with `Access-Control-Allow-Origin: *`, so no sink-style host rule is
  needed for it.
- Options page copy: the "Only Atlassian Cloud sites" message in `AddTrackerForm` becomes
  generic, built from the source name and its host rules; the placeholder likewise.

### Apple Reminders sink (`packages/providers/src/sinks/apple-reminders.ts`, exported `appleReminders`)

- `id: 'apple-reminders'`, `name: 'Apple Reminders'`, `hosts: ['https://caldav.icloud.com/*',
  'https://*.icloud.com/*', 'http://localhost/*', 'http://127.0.0.1/*']`.
- Settings, in order: `channel` (select, required; options `shortcut` "Shortcut (Reminders on
  this device)" first, `caldav` "iCloud CalDAV (app-specific password)"); `shortcut` (text,
  placeholder `Add Reminder from Ticket`, help names the recipe in `docs/PROVIDERS.md`); `list`
  (text, "Default list", optional, both channels); `server` (url, "CalDAV server", placeholder
  `https://caldav.icloud.com`, help "iCloud only for now; leave blank."); `appleId` (email,
  "Apple Account email"); `appPassword` (secret, "App-specific password", help as required in
  Constraints, pointing at account.apple.com, Sign-In and Security).
- `capabilities: { note: {}, url: 'field', dueDate: { time: false }, tags: { shape: 'list' },
  project: { shape: 'free-text' }, flag: true, priority: false }`. `project` is the list name.
- `delivery`: `caldav` → `'api'`; anything else → `'url-scheme'`.
- Shortcut channel: `send` returns `open-url` with `shortcuts://run-shortcut?name=<shortcut or
  default>&input=text&text=<JSON>`; JSON keys exactly `title, notes, due, list, flagged, url,
  tags` as in the spike (`due` and `list` absent when empty; `list` is `draft.project` else the
  account's `list`). `verify` answers `{ ok: true, message: 'Runs the "<name>" Shortcut when you
  send. Build it from the recipe in docs/PROVIDERS.md.' }`.
- CalDAV channel, discovery (all through `ctx.fetch`, Basic auth header on every request,
  hrefs resolved against the request URL, redirects never relied on for auth):
  1. `PROPFIND <server>/` depth 0 for `current-user-principal`;
  2. `PROPFIND <principal>` depth 0 for `calendar-home-set`;
  3. `PROPFIND <home>` depth 1 for `displayname` and `supported-calendar-component-set`; keep
     responses whose component set includes `VTODO`: `{ name, href }[]`.
  XML is read with regular expressions over the response text, namespace prefixes ignored
  (`DOMParser` is not in a service worker).
- CalDAV `send`: list = `draft.project`, else `list` setting, else the first VTODO collection;
  a named list that is not found is an `error` naming the lists that exist (not retryable).
  `PUT <collection><uid>.ics` with `If-None-Match: *`, `Content-Type: text/calendar;
  charset=utf-8`. 201 or 204 → `{ kind: 'created', id: uid }`. 401 or 403 → error "Apple Account
  or app-specific password rejected." (not retryable); other failures → error with the status,
  retryable.
- VTODO: `BEGIN:VCALENDAR`, `VERSION:2.0`, `PRODID:-//prometheas//ticket-2-task-manager//EN`,
  `BEGIN:VTODO`, `UID`, `DTSTAMP` (UTC, from `new Date()` at send), `SUMMARY`, `DESCRIPTION`
  when note non-empty, `URL` when set, `DUE;VALUE=DATE:YYYYMMDD` when set, `CATEGORIES` from
  tags when any, `PRIORITY:1` when flagged (Reminders shows it as high priority: the closest
  CalDAV expression of a flag), `STATUS:NEEDS-ACTION`, `END:VTODO`, `END:VCALENDAR`. Text
  escaped per RFC 5545 (`\\`, `;`, `,`, newline → `\n`); lines folded at 75 octets; CRLF.
  Pure function `vtodo(draft, { uid, now })` so tests can pin bytes.
- CalDAV `verify`: discovery, then `{ ok: true, message: 'Found N reminder lists: A, B.' }`;
  zero lists → `{ ok: false, message: 'Signed in, but no reminder lists are reachable over
  CalDAV. Upgraded iCloud Reminders may not be exposed; use the Shortcut channel.' }`; 401 or
  403 → `{ ok: false, message: 'Apple Account or app-specific password rejected.' }`; missing
  email or password → `{ ok: false, message: ... }` naming the missing field.

### Demo server

- `scripts/demo-server.mjs` becomes a router; the fakes move to `scripts/demo/jira.mjs`,
  `scripts/demo/github.mjs`, `scripts/demo/caldav.mjs`, each exporting `handle(url, req, res)`
  returning whether it answered. Jira behaviour unchanged.
- GitHub: `GET /octo/demo/issues/7` serves `demo/github-issue.html` (title in `bdi.js-issue-title`,
  state in `.State`); `GET /api/v3/repos/octo/demo/issues/7` answers the REST shape used above;
  `GET /api/v3/user` answers 401 without `Authorization`, else a demo user with `id` and `login`.
- CalDAV under `/caldav/`: PROPFIND on `/caldav/`, `/caldav/principal/` and `/caldav/home/`
  answer the three discovery steps with two lists, `Reminders` (`/caldav/home/reminders/`) and
  `Work` (`/caldav/home/work/`), both VTODO; PUT into either stores the body in memory and
  answers 201; `GET /caldav/home/<list>/` answers the stored items as JSON `{ items: [{ href,
  body }] }` for tests and hand checks. Any method without an `Authorization` header gets 401.

### Tests

- Contract tests for both providers via `sourceContract` and `sinkContract`; unit tests for
  `detect` edge cases, the ticket mapping, `vtodo` bytes, discovery parsing (fixtures from real
  iCloud response shapes), error mapping, the Shortcut payload.
- Core: `permissionRules` and manifest tests.
- e2e, Chromium against the demo server: the pill appears on `/octo/demo/issues/7` with the
  title; a Reminders account on the CalDAV channel with server `http://localhost:4173/caldav/`,
  email and password set through the options page, "Test" reports two lists, and a send from
  the GitHub page creates an item whose body contains the ticket summary (read through the JSON
  listing).

### Docs

- `docs/PROVIDERS.md`: anatomy of a source and a sink, the two halves and purity, host rules,
  settings and secrets, capabilities and shaping, the contract kit, registry entry, demo server
  fake, smoke checklist row, and the Reminders Shortcut recipe moved from the spike README.
- README: status (M5), what works, setup steps for GitHub and Reminders, the CalDAV caveat.
- ROADMAP: M5 rewritten to what shipped; decision 5 updated with the two channels and the
  result of the user's iCloud test if known, else marked "awaiting the user's iCloud test".
- Smoke checklist: GitHub pill check and Reminders checks (Shortcut handoff; CalDAV Test), per
  browser; Safari needs the icloud.com permission granted.
- AGENTS.md layout and the ADR index.

## Left to the builder

Regular expressions for the XML; the exact wording of notices not pinned above; how the demo
GitHub page looks; test fixture content; where in README the new steps sit; whether the options
page needs a hint that `server`, `appleId` and `appPassword` matter only for the CalDAV channel
(OmniFocus solves this with help text; do the same).

## Addendum, 2027-01-01: origin stamp on delivered reminders

### Intent

The user wants reminders to stay linked to the tickets they came from, so a later milestone can
scan what the extension manages, ask the tracker what changed (status, new comments, edits) and
tell the user. Decided with the user: sync is **alert-only**. Sync never rewrites, completes or
deletes a reminder, and never writes to the tracker. The stamp ships with M5 (this PR); the scan
and the alerts are M6 work and wait for the real iCloud round-trip test.

### Approaches

- Parse the ticket key back out of the reminder's URL. Free, but fragile (custom hosts, GitHub
  pull URLs, edited notes) and tells nothing about when the reminder was made.
- Stamp the VTODO with `X-` properties (RFC 5545 allows private properties). Needs the sink to
  know the ticket, which the draft does not carry today. Chosen: explicit, cheap, and the
  generic shape every future sink with free-form metadata can reuse.
- Derive the UID from the ticket so a second send fails with 412. Rejected for now: whether a
  ticket may have two reminders is M6's dedupe decision (ROADMAP), and the stamp makes duplicates
  detectable anyway. UID stays `t2tm-<uuid>`.

### Core

- `TaskOrigin { source: string; instance: string; key: string; fetchedAt: string }` in
  `packages/core/src/domain/task.ts`, exported from `@t2tm/core`. `fetchedAt` is the ticket's
  ISO 8601 `fetchedAt`: the tracker state the reminder reflects, which is what a later scan
  compares with the tracker's "updated" time.
- `TaskDraft.origin?: TaskOrigin`. `buildDraft` fills it from the ticket. `shapeDraft` and the
  draft editor keep it (both spread the draft). A draft built without a ticket, such as a template
  preview, has none.

### Reminders sink

- `vtodo()` writes, right after `DTSTAMP` and only when `draft.origin` is set:
  `X-T2TM-SOURCE`, `X-T2TM-INSTANCE`, `X-T2TM-TICKET` (TEXT values, escaped like every other
  TEXT) and `X-T2TM-SYNCED` (the origin's `fetchedAt` as a UTC `DATE-TIME`, same shape as
  `DTSTAMP`). Names are ours (`T2TM`), so no server interprets them.
- The Shortcut channel gets no stamp: the Shortcuts "Add New Reminder" action has no custom
  fields, and the extension cannot read reminders back through a URL scheme. Sync over the
  Shortcut channel is a non-goal; the notes keep the ticket URL as before.

### Probe script

The user-run iCloud probe moves into the repo as `scripts/icloud-caldav-probe.sh` so anyone can
answer "does my iCloud expose Reminders over CalDAV, and does it keep our stamp?". After listing
the VTODO-capable collections it offers a round trip: with explicit confirmation it PUTs one
stamped VTODO into the first reminder list, GETs it back, reports whether every `X-T2TM-` line
survived, then DELETEs it. It reads the password with `read -s`, never echoes it, and writes
nothing without the confirmation.

### Tests and docs

- Core: `buildDraft` sets `origin` from the ticket; `shapeDraft` keeps it under a sink that strips
  everything else.
- Providers: `vtodo` with an origin emits the four lines in order and escapes them; without one it
  emits none; the CalDAV deliver test asserts the PUT body carries `X-T2TM-TICKET`.
- e2e (matrix): the stored bodies contain `X-T2TM-SOURCE:github` / `X-T2TM-TICKET:octo/demo#7`
  and `X-T2TM-SOURCE:jira` / `X-T2TM-TICKET:DEMO-42`.
- ADR 0011 records the stamp and the alert-only rule. `docs/PROVIDERS.md` names the stamp in the
  sink section. ROADMAP: M5 gains the stamp, M6 gains "ticket sync, alert-only", decision 10
  settles alert-only. README mentions the probe script next to the CalDAV caveat.
