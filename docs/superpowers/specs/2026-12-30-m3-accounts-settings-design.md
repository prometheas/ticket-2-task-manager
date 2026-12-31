# M3: accounts and settings (Jira Cloud only)

Design, 2026-12-30. Tracked by GitHub issue 11 (the M3 milestone). Follows the M2 walking
skeleton (issue 9, PR 10).

## Intent

Make the extension trustworthy with more than one Jira account and give settings a shape that
needs no documentation. The roadmap's M3 also names credential storage; this milestone lays it
down and exercises it once, with an optional Jira API token, so later providers (GitHub tokens,
Todoist tokens) land on a proven path.

## Goals

- Persistent credential store behind the background, implementing core's `CredentialStore`.
- Jira Cloud optional login with email + API token (Basic auth), falling back to the browser
  session when absent. First secret field end to end.
- Multi-account Jira is correct: two sites or two logins are two accounts, each with its own
  defaults; account writes never race; instance hosts compare case-insensitively.
- Options page: edit names and settings for both kinds of account, see who the account is and
  when it was last seen, add a Jira Cloud site before visiting it, confirm before removing, see
  feedback on save and test. Templates: reset the default, no blank names, saved indicator.
- M2 leftovers that belong here: ticket URL no longer appears twice in OmniFocus notes.

## Non-goals

- Custom Jira hosts (Data Center, `jira.company.com`), optional host permissions, dynamic
  content-script registration. Cloud only: the user confirmed 2026-12-30.
- OAuth. Cookies cover Cloud in the browser; tokens cover the rest.
- Credential encryption at rest, sync storage, import/export.
- Firefox or Safari (M4).

## Constraints

- Core stays the contract: additions only (two message types, one engine fix). The contract kit
  and every M1/M2 test keep passing unchanged.
- Secrets live only in `storage.local` under `local:credentials`, keyed by opaque `CredentialRef`
  (`cred_<uuid>`), never alongside account records, never in `sync`, never sent back to a page.
  Only the background reads them. Removing an account deletes its credentials. The options page
  shows "Set" or "Not set" and offers Replace and Clear; it never displays a stored value.
- Provider code reads a secret only through `ctx.credential(fieldKey)` (ADR 0005).
- No `chrome.*`; `browser.*` via `#imports`. Content script stays on the page half (AGENTS.md).
- Same toolchain and commands as M2 (`nix develop -c pnpm ...`); Vitest for units, Playwright
  against the demo server for the flows.

## Approaches considered

1. **Background-owned writes (chosen).** The options page sends `account:secret` and
   `account:remove` to the background, which owns the credential store and a write lock. One code
   path touches secrets and account lists. Costs two message types in core's protocol.
2. **Options page writes storage directly.** Fewer messages, but two runtimes mutate accounts and
   credentials, so the write lock cannot be enforced and secret handling spreads across files.
3. **Identity-correct `ticket:resolve`.** Resolve would call `identify` first to pick the right
   account's token. Adds a `/myself` round trip before every ticket fetch. Rejected: the panel's
   account (and so its defaults) already comes from `account:ensure`; the fetch picks the most
   recently seen account on the instance, which is the signed-in one in practice.

## Decisions

- Credential store: `LocalCredentialStore` in `apps/extension/utils/credentials.ts` over one
  `storage.local` item `local:credentials: Record<string, string>`.
- Protocol additions: `account:secret { kind: 'tracker' | 'sink'; accountId; fieldKey; value: string | null }`
  (set or clear one secret; old ref deleted; account record updated) and
  `account:remove { kind; accountId }` (deletes the record and its credentials). Replies `{ ok: true }`.
- Background builds a per-account connector/sink context: `ctxFor(account)` resolves
  `credential(fieldKey)` through the store by the account's `credentials[fieldKey]`.
- Account writes (`account:ensure`, `account:secret`, `account:remove`, the prefs write in
  `task:send`) run through one promise-chain lock in the background.
- Instance hosts are normalized to lowercase where they enter (detect result, manual add) and
  compared lowercase.
- Jira settings: `email` (kind `email`) and `apiToken` (kind `secret`). With both present,
  requests send `Authorization: Basic base64(email:token)` and `credentials: 'omit'`; otherwise
  the browser session as today.
- Adding a Jira Cloud site on the options page validates the host against the registry's host
  rules, then reuses `account:ensure` (which already creates and identifies the account).
- `shapeDraft` appends the ticket URL to the note only when the note does not already contain it.
- ADR 0008 records the credential storage policy.

## Left to the builder

Exact copy for help texts and empty states; relative-time wording; CSS for the secret field
and the Add-site form; how `confirm()` is phrased.
