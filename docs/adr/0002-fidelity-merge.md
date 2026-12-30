# ADR 0002: Merge ticket layers by fidelity

## Status

Accepted, 2026-12-30

## Context

The same ticket is described three times: by its URL, by the page DOM and by the tracker API.
Each is more complete than the one before, but each arrives at a different time and any of the
later ones can be missing or fail.

## Decision

`ticketFromDetected` builds a `Ticket` at fidelity `url`, using the key as the title.
`mergeLayers` overlays the `dom` result of `readPage`, then the `api` result of `fetchTicket`,
field by field. A defined value from a higher layer wins, empty ones included, and a lower value
survives where the higher one is undefined. `fidelity` is the highest layer that supplied a title.
`safeReadPage` turns a scraper that throws into an empty layer.

## Consequences

There is always a usable ticket, even with no DOM match and no credentials.
A connector or page reader must leave a field undefined when it does not know the value.
A broken scraper is silent: the only sign is a lower fidelity.
`TICKET_KEYS` must list every `Ticket` field, and the type checker enforces that.
