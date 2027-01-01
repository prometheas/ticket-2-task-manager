# ADR 0011: Reminders carry an origin stamp, and sync only alerts

## Status

Accepted, 2027-01-01

## Context

A reminder had no link back to its ticket beyond the URL. Parsing the ticket out of the URL is
fragile (custom hosts, pull request URLs, edited notes) and says nothing about the tracker state
the reminder was made from. The user wants to be told when a ticket changes.

## Decision

`TaskDraft` has an optional `origin` (source, instance, ticket key, fetch time), which drafts
built from a ticket carry. The CalDAV channel writes it on the VTODO as the private properties
`X-T2TM-SOURCE`, `X-T2TM-INSTANCE`, `X-T2TM-TICKET` and `X-T2TM-SYNCED`. The UID stays random.

**Sync is alert-only: it never changes a reminder and never writes to the tracker.**

## Consequences

The M6 scan can find the reminders the extension manages and compare `X-T2TM-SYNCED` with the
tracker's updated time. The Shortcut channel gets no stamp and cannot be scanned.
An edited reminder should keep the stamp; this is unverified until the probe or a real edit shows it.
That iCloud keeps the properties is unverified; `scripts/icloud-caldav-probe.sh` checks it.
