# ADR 0008: Credential storage

## Status

Accepted, 2026-12-30

## Context

M3 stores the first secret, an optional Jira API token, and later providers will need tokens
too. ADR 0005 keeps secrets out of account records but left the persistent store open.

`storage.sync` would copy secrets off the device to the user's other synced browsers. Chrome's
`chrome.storage` documentation (developer.chrome.com/docs/extensions/reference/api/storage) warns
that storage areas are not encrypted and should not hold confidential data; Chrome Sync encrypts
with a passphrase only when the user sets one. Encryption at rest is left out for now: without
asking the user for a passphrase, any key the extension held would sit in the same profile.
Revisit if a browser keystore API appears.

Scope is Jira Cloud only (ruled 2026-12-30), which an API token or the
browser session covers, so there is no OAuth.

## Decision

- Secrets live only in `storage.local`, in one item, `local:credentials`.
- Account records hold opaque `cred_<uuid>` references. Values are never stored beside the
  records, nor in `sync`.
- Only the background reads them; providers get one through `ctx.credential(fieldKey)`.
- Values are set and cleared only through `account:secret`; `account:remove` deletes them. Both
  run under the background lock.
- The options UI is write-only: it shows Set or Not set and offers Set, Replace and Clear.

## Consequences

Secrets are unencrypted in the browser profile; anyone who can read the profile can read them.
Background-only access is a rule of this code, not a boundary the browser enforces.
Tokens do not follow the user to another browser and have to be entered again there.
