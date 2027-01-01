# Provider authoring guide

How to add a tracker (a source) or a task app (a sink). The contracts are in
[`packages/core/src/contracts`](../packages/core/src/contracts); this guide covers what the types
do not say. Copy the nearest existing provider and change it.

## Where providers live, and the M5 rule

| What | Where |
| ---- | ----- |
| Sources | `packages/providers/src/sources/` (`jira-cloud.ts`, `github-issues.ts`) |
| Sinks | `packages/providers/src/sinks/` (`omnifocus.ts`, `apple-reminders.ts`) |
| Sink helpers | beside the sinks: `url-scheme.ts`, `caldav.ts`, `vtodo.ts` |
| Registry | `createRegistry` in `packages/providers/src/index.ts` |
| Tests | `packages/providers/test/` |

A provider touches only `packages/providers` plus its registry entry
([roadmap](ROADMAP.md), M5). The demo fake, e2e test (in `apps/extension/e2e/`) and docs below
come with it, but no app code and nothing in `packages/core` may change or name your provider. The
options page, panel and manifest are built from what the provider declares. If you find you need a
core change, the contract is wrong: fix the contract, with its own tests and an
[ADR](adr/README.md).

No `chrome.*`, `browser.*` or storage in a provider. Network goes through `ctx.fetch`, secrets
through `ctx.credential`.

## A source

A `TicketSource` ([`source.ts`](../packages/core/src/contracts/source.ts)) has two halves,
split by where they run ([ADR 0001](adr/0001-runtime-split.md)):

- `page` (`SourcePage`): `detect` and `readPage`. Runs in the content script. Pure, synchronous,
  DOM only, no context, no network. Read only the `doc` you are given.
- `connector` (`SourceConnector`): `fetchTicket` and the optional `identify`. Runs in the
  background, with `ConnectorContext` (`fetch`, `account`, `credential`).

### `hosts`, `settings`, `capabilities`

`hosts` is a list of `HostRule` match patterns ([`hosts.ts`](../packages/core/src/contracts/hosts.ts)).
It decides where the content script runs and which host permissions the extension asks for. It also
limits which sites the options page lets a user add.

```ts
hosts: ['https://github.com/*', 'http://localhost/*', 'http://127.0.0.1/*'],
```

The two local rules let the demo server stand in for your tracker.

A source has no permission-only list like a sink's. An API on another origin works without one only
if it allows cross-origin calls: `api.github.com` is not in GitHub's `hosts` and answers with
`Access-Control-Allow-Origin: *`. Adding an API origin to `hosts` also injects the content script
there, so an API without CORS headers currently needs a core change, as sinks did in
[ADR 0010](adr/0010-sink-host-rules.md).

`settings` is a list of `FieldSpec` ([`fields.ts`](../packages/core/src/contracts/fields.ts)),
stored per tracker account and read as `ctx.account?.settings.<key>`. `ctx.account` is absent
until an account exists, so work without it. For tokens see [Secrets](#secrets).

`capabilities` is a `SourceCapabilities`
([`capabilities.ts`](../packages/core/src/contracts/capabilities.ts)). Declare what is true. The
extension currently acts on `identity` only: when false, `identify` is not called.

### `detect`

Return `null` for anything that is not a ticket page of yours, including a string that is not a
URL. Otherwise return `Detected`:

```ts
return {
  instance: host,                                    // 'github.com', or 'localhost:4173'
  key: `${owner}/${repo}#${number}`,                 // the ticket's id, as users write it
  url: `${origin}/${owner}/${repo}/${kind}/${number}`, // canonical: no query, hash or subpage
};
```

- `detect` must be deterministic. The panel compares results to decide whether the ticket changed.
- Every source that matches `localhost` sees every demo URL, so your path pattern must not
  collide with another source's. Registration order breaks ties.
- Exclude paths that look like tickets but are not (`RESERVED_OWNERS` in `github-issues.ts`).
- The content script calls `registry.detect(url, {})`: `instances` is empty in the extension
  today. Recognise your hosts by name; a user-added custom host is not detected.

### `readPage`

Query `doc` for what the page shows, usually the title and status. A selector list can cover
several page layouts, but its order gives no priority: `querySelector('a, b')` returns the first
match in document order. So each selector must match only the right element; if you need priority,
query them one at a time. Leave a field out when it is missing or empty:

```ts
const TITLE = 'bdi.js-issue-title, [data-testid="issue-title"], h1 bdi';
const title = doc.querySelector(TITLE)?.textContent?.trim();
return { ...(title && { title }) };
```

Return only `Ticket` fields ([`ticket.ts`](../packages/core/src/domain/ticket.ts)). The page is
read again after an in-page navigation, and after a slow render.

### `fetchTicket` and `identify`

`fetchTicket(detected, ctx)` returns a `Partial<Ticket>`. `source`, `instance`, `key` and `url`
already come from `detect`.

- Layers merge field by field: API over page over URL
  ([ADR 0002](adr/0002-fidelity-merge.md)). Any defined value wins, an empty string included,
  so omit what you do not have.
- `dueDate` is `YYYY-MM-DD`. `labels` is always an array.
- Throw on a non-2xx response (see `GitHubApiError`). The extension then shows what the page and
  URL gave. The error is logged, so keep tokens and request headers out of its message.
- Set `credentials` on purpose: `'omit'` when you authenticate with a header, `'include'` when
  you rely on the user's browser session (see `jiraAuth`).
- Use `http` only for local hosts (see `apiBase`).

`identify(instance, ctx)` returns the signed-in user's `Identity`, or `null` on any failure. Give
it an `externalId`: a tracker account is keyed by source, instance and that id
([ADR 0005](adr/0005-account-identity-and-credential-refs.md)).

The extension first calls `identify` with no account, so a browser session answers for whoever is
signed in (Jira). If that returns `null` and the most recently seen account on the instance has a
stored secret, it calls again with that account (GitHub, which needs its token), and the identity
returned is recorded on that account. So `identify` must cope without
an account: `ctx.account` is then absent and `ctx.credential` returns `null`. Once the account
exists and a token is saved, the next visit identifies through it.

## A sink

A `TaskSink` ([`sink.ts`](../packages/core/src/contracts/sink.ts)) declares `id`, `name`,
`settings`, `capabilities`, optional `hosts`, and `delivery`, `send` and optional `verify`.
`send` takes a `TaskDraft` ([`task.ts`](../packages/core/src/domain/task.ts)) and a `SinkAccount`
([`account.ts`](../packages/core/src/domain/account.ts)), and returns a `SendResult`
([`results.ts`](../packages/core/src/contracts/results.ts)). Read your settings as
`account.settings.<key>`.

### `settings` and channels

One app can offer several ways in. Make that a `select` setting called `channel`, first in the
list, and branch on it. A new account takes the first option, so put the safest one there.

```ts
{ key: 'channel', label: 'Delivery', kind: 'select', required: true,
  options: [{ value: 'shortcut', label: 'Shortcut (Reminders on this device)' }, /* ... */] },
```

The form shows every field whatever the channel, so say in `help` which channel a field is for.

### `capabilities` and shaping

`SinkCapabilities` says what the app can take. `false` means unsupported; declare support with the
shape, for example `note: {}` (no length limit) or `priority: { levels: 3 }` (or `4`). `flag` has
no shape; it is a plain boolean (`flag: true`). The panel hides inputs the sink cannot use, and
`deliver` passes the draft through `shapeDraft`
([`deliver.ts`](../packages/core/src/engine/deliver.ts)) before `send`:

| Capability | Effect on the `TaskDraft` your `send` receives |
| ---------- | ---------------------------------------------- |
| `note: false` | `note` is `''` |
| `note: { maxLength }` | `note` is cut to it |
| `url: 'in-note'` | url appended to the note (kept within `maxLength`), `url` is `''` |
| `url: 'field'` | `url` kept |
| `url: false` | `url` is `''` |
| `dueDate: false` | `dueDate` removed |
| `tags: false` | `tags` is `[]` |
| `tags.shape: 'single'` | tags joined into one, by `separator` or `', '` |
| `project: false` | `project` removed |
| `flag: false` | `flagged` is `false` |
| `priority: false` | `priority` removed |

So `send` maps what it gets and does not re-check capabilities. Declaring `note: false` with
`url: 'in-note'` is rejected by the contract kit. `dueDate.time` has no effect yet (dates carry no
time), and nothing in the extension calls `project.options`, so declare `'free-text'`. `project` is
then a name as typed: if your app needs a project id, look it up by name in `send`. `priority`
arrives as `low`, `medium` or `high` whatever `levels` says; map it to your app's scale.

### `delivery`, `send` and `SendResult`

Drafts built from a ticket carry `origin`; a sink with free-form metadata stores it so the M6 scan
can find the task again. Reminders over CalDAV writes it as `X-T2TM-` properties
([ADR 0011](adr/0011-origin-stamp.md)). URL-scheme sinks have nowhere to put it.

`delivery(account)` returns `'api'`, `'url-scheme'` or `'mail'`. It must be pure: the options page
calls it too. Sinks never open URLs; they return them
([ADR 0006](adr/0006-host-executed-delivery.md), [ADR 0007](adr/0007-page-executes-open-url.md)).

```ts
return { kind: 'created', id: uid };                  // api delivery only; `url` if you have one
return { kind: 'open-url', url: `shortcuts://...` };  // url-scheme or mail only
return { kind: 'error', retryable: false, message };  // any delivery
```

- A `kind` that does not fit the delivery is reported as a contract violation.
- Return errors, do not throw. A thrown error becomes a retryable error whose message the user
  sees.
- `retryable: false` for what the user must fix (bad password, unknown list, missing setting).
- Build query strings with `qs` from `url-scheme.ts` (spaces as `%20`, empty values left out).
- The outcome of `open-url` cannot be observed. Never claim the task exists.

### `hosts` (api sinks)

List every origin you `fetch` ([ADR 0010](adr/0010-sink-host-rules.md)):

```ts
hosts: ['https://caldav.icloud.com/*', 'https://*.icloud.com/*', 'http://localhost/*', /* ... */],
```

`Registry.permissionRules()` adds these to `host_permissions`. `Registry.hostRules()` (sources
only) feeds the content script, so your app's site is never injected. URL-scheme and mail sinks
declare none. A new origin changes what the browser asks the user to grant.

If a server answers with URLs you then call with credentials, check each one first, as `isTrusted`
in `caldav.ts` does, and set `redirect: 'error'`, since a followed redirect skips that check. Parse
XML without `DOMParser`: a service worker has none.

### `verify`

Optional. It adds a Test button to the account card. Return `{ ok, message }` and do not throw.
Make it a real probe where you can: the CalDAV channel signs in and names the reminder lists it
reaches. Where nothing can be checked, say what will happen on send.

## Secrets

[ADR 0008](adr/0008-credential-storage.md) has the storage rules. For a provider:

- Declare the field with `kind: 'secret'`. The UI is write-only and stores the value apart from
  the account. Read it with `await ctx.credential('<field key>')`; `null` means not set.
- Never put a secret in `settings`, a URL, a log, or an error or result message. A network error
  can quote the request, so do not pass an unknown error's text through (see `toFailure` in
  `apple-reminders.ts`).
- A secret can only be set after the account is saved, so `required` does not apply to it. Handle
  its absence in `send` and `verify`.
- `help` should say what the secret is for and where to revoke it. If it reaches more than your
  provider needs, say that, and that it is stored unencrypted (see `appPassword`).
- A `placeholder` must not look like a real token.

## The contract kit

Both live in `packages/core/testing`, imported from `@t2tm/core/testing`. A provider without a
passing suite does not merge. One file per provider: `packages/providers/test/<name>.contract.test.ts`.

### `sourceContract(source, fixtures)`

See `github-issues.contract.test.ts`. `SourceFixtures`:

- `detect`: `{ url, instances?, expect }` cases. Include tickets, near misses expecting `null`,
  and a local demo URL.
- `page`: `{ html, detected, expect }` for `readPage`.
- `api`: `{ response, detected, expect }`. `response` answers every fetch, as JSON.
  `ctx.credential` returns `null`, and there is no account.
- `accounts`: optional `TrackerAccount`s, checked for secrets in `settings`.

At least one of `page.expect` and `api.expect` needs a title, and results may hold only `Ticket`
keys. Purity: `detect`, `readPage` and `fetchTicket` run with `PURITY_GLOBALS`
([`purity.ts`](../packages/core/testing/purity.ts): `fetch`, `document`, `chrome`, `location` and
others) replaced by proxies that throw.

### `sinkContract(sink, fixtures)`

See `apple-reminders.contract.test.ts`. `SinkFixtures`:

- `accounts`: one per channel.
- `drafts`: optional; the default fills every field.
- `fetch`: a fake server for api channels. The default answers `{}`.

It checks that `send` gets the shaped draft, does not throw, and returns a kind that fits
`delivery`; that `verify` returns exactly `{ ok, message }`; and that the settings render and hold
no secrets. `fetch` and `XMLHttpRequest` globals throw while `send` and `verify` run.

`ctx.credential` always returns `null` here, so the kit never reaches a signed-in success path.
Cover that, error mapping and exact payload bytes in your own tests
(`apple-reminders.test.ts`, `caldav.test.ts` with `caldav-fixtures.ts`, `vtodo.test.ts`).

## Registry entry and smoke test

In `packages/providers/src/index.ts`, export the provider and register it:

```ts
return new Registry().addSource(jiraCloud).addSource(githubIssues) /* .addSink(...) */;
```

Then add its `id` to the lists in `packages/providers/test/smoke.test.ts`. Ids are stored in user
accounts, so never change one. Run:

```sh
nix develop -c pnpm typecheck
nix develop -c pnpm test
```

## Demo server fake and e2e

Every provider that can be faked is, so it can be tried without a real account.

1. Add `scripts/demo/<name>.mjs` exporting `handle(url, req, res)`, which returns `true` when it
   answered. `send` and `html` come from `scripts/demo/respond.mjs`.
2. Add it to `fakes` in `scripts/demo-server.mjs`, and to the startup message.
3. A source also needs a page in `demo/` with the elements `readPage` selects, and the API
   endpoints it calls. An api sink needs its endpoints, a way to read back what it stored, and a
   401 when credentials are missing (see `scripts/demo/caldav.mjs`).
4. Point the provider at it: a source by its local URL, a sink through a server setting
   (`server` on Apple Reminders).
5. Add a path through the built extension in `apps/extension/e2e/`. `matrix.spec.ts` covers
   detect, add an account, set a secret, Test, send, and read the stored item back.

`nix develop -c pnpm demo` runs the fakes on port 4173. `nix develop -c pnpm e2e` starts its own,
so stop the first.

## Smoke checklist row

In [the smoke checklist](SMOKE-CHECKLIST.md), add the hand checks for your provider under each of
Chrome, Firefox and Safari, and a column for each in the Results table. Cover what e2e cannot: a
real URL-scheme or Shortcut handoff, a real account's Test, and any permission Safari must grant
for a new origin.

## Docs to touch

In the same change:

- [README](../README.md): what works, setup steps, caveats.
- [ROADMAP](ROADMAP.md): the milestone, and any decision you settled.
- [AGENTS.md](../AGENTS.md): the Layout block's list of sources and sinks.
- The smoke checklist, above. This guide, if you changed a contract or the kit.
- An [ADR](adr/README.md) and its index entry, for a contract change.

## Apple Reminders Shortcut recipe

The `shortcut` channel of Apple Reminders needs this, because Reminders has no "add" URL scheme.
The extension runs a Shortcut and hands it the task as JSON. Build it once in the Shortcuts app,
named `Add Reminder from Ticket` (or any name you then enter as **Shortcut name** in the account
settings):

1. **Get Dictionary from** the input. Click the pale "Input" placeholder in that action and pick
   **Shortcut Input** explicitly. Left unbound, the first action receives nothing and the run fails
   with "No title was provided".
2. **Add New Reminder**. For each text field, click into it, pick the Dictionary variable, click
   the chip, and set *Get Value for Key*:
   - Title: `title`
   - Notes: `notes`
   - URL: `url`
   - Alert: Custom, date from `due` (Shortcuts skips a blank date)
   - Flag: `flagged`
   - Priority: leave empty
   - List: pick one in the action
3. **Tags** will not accept the key-extraction chip. Add a separate **Get Dictionary Value** action
   (Value for `tags` in Dictionary) above the Add action and drop its output, *Dictionary Value*,
   into the Tags field.
4. Nothing in the ⓘ panel needs enabling for URL or CLI runs.

Test without the extension from Terminal:

```sh
echo '{"title":"hello from cli","notes":"n","tags":["demo"]}' > /tmp/t2t.json
shortcuts run "Add Reminder from Ticket" --input-path /tmp/t2t.json
```

Payload keys (`reminderPayload` in `apple-reminders.ts`):

| Key | Value |
| --- | ----- |
| `title` | string |
| `notes` | string |
| `due` | `YYYY-MM-DD`; absent when there is no due date |
| `list` | the task's project, else the account's default list; absent when neither is set |
| `flagged` | boolean |
| `url` | the ticket URL |
| `tags` | list of strings |

As written, the recipe files every reminder in the list picked in step 2. On the Shortcut channel
the `list` key, and so the **Default list** setting and the task's project, are ignored.
The first run from the extension asks you to allow it to open Shortcuts.
